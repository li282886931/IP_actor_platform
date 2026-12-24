import { validateIntent, financePayload, reportFilePath, draftKey } from './domain.js'
import { request, session, authHeaders, saveDraft, setProject, currentProject, API_BASE } from './request.js'
import { runtime } from './platform.js'
export function makeWorkflow(platform=runtime) {
  let busy=false
  async function run(operation) {if(busy)return null;busy=true;try{return await operation()}finally{busy=false}}
  return {
    createIntent(fields) {return run(async()=>{
      const payload=validateIntent(fields);saveDraft(fields,platform)
      const s=session(platform), pid=currentProject(platform), signature=JSON.stringify([s.user?.id,s.tenant?.id,payload])
      const attemptKey=draftKey(s.user,s.tenant,pid>0?'submitted-intent-'+pid:'submitted-intent')
      const intentAttempt=platform.getStorageSync(attemptKey)
      if (intentAttempt?.signature===signature && intentAttempt.id) {setProject(intentAttempt.id,platform);return intentAttempt.result}
      const saved=await request(pid>0?'/projects/'+pid+'/versions':'/projects','POST',payload,platform)
      const result=pid>0?{...payload,id:pid,current_version_id:saved.id}:saved
      setProject(result.id,platform);saveDraft(fields,platform)
      const attempt={signature,id:result.id,result}
      platform.setStorageSync(attemptKey,attempt)
      platform.setStorageSync(draftKey(s.user,s.tenant,'submitted-intent-'+result.id),attempt)
      return result
    })},
    calculate(fields) {return run(()=>request('/finance/calculate','POST',financePayload(fields,currentProject(platform)),platform))},
    analyze() {return run(()=>request('/projects/'+currentProject(platform)+'/report-suites/analyze','POST',{use_ai:true,purpose:'当前意向第一份判断'},platform))},
    retryReport(id) {return run(()=>request('/projects/'+currentProject(platform)+'/report-suites/'+id+'/retry','POST',{},platform))},
    task(id,action,result='') {return run(()=>request('/tasks/'+id+'/'+action,'POST',action==='submit'?{result}: {},platform))},
    async openReport(suite,key,preview=false) {
      if (busy) return
      const file=suite.files.find(f=>f.key===key)
      if (!file || file.status!=='completed' || preview && file.preview_status!=='completed') throw new Error('报告尚未生成完成，请重试。')
      const before=session(platform), pid=currentProject(platform)
      return run(()=>new Promise((resolve,reject)=>platform.downloadFile({
        url:API_BASE+reportFilePath(pid,suite.id,key,preview),header:authHeaders(platform),timeout:300000,
        success(result) {
          const now=session(platform)
          if (before.token!==now.token || before.tenant?.id!==now.tenant?.id || currentProject(platform)!==pid) {reject(new Error('账号或项目已切换，请重新打开。'));return}
          if (result.statusCode!==200) {reject(new Error(result.statusCode===403?'缺少报告下载权限。':'下载失败，请重试'));return}
          platform.openDocument({filePath:result.tempFilePath,fileType:preview?'pdf':key==='R01'?'xlsx':'docx',showMenu:true,success:resolve,fail:reject})
        },fail:reject
      })))
    }
  }
}
