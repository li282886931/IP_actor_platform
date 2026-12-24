// Read-only production acceptance; sessions stay in the supplied private file.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import manifest from '../pen/manifest.js'
import {queryFor,category,canVisit,rolePrefix} from '../services/domain.js'
const sessions=JSON.parse(readFileSync(process.env.QA_SESSIONS,'utf8'))
const output=process.env.QA_OUTPUT
const base='https://ruiyinchang.com/api'
const checks=[], pages=[]
async function call(actor,path,method='GET',body) {
  const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json','X-Client-Source':'mp',
    ...(actor?{Authorization:'Bearer '+actor.token,'X-Tenant-Id':String(actor.current_tenant.id)}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(90000)})
  const text=await response.text();let json
  try{json=JSON.parse(text)}catch{json=null}
  return {status:response.status,wrapped:json?.code===0,data:json?.data,detail:json?.detail}
}
for(const actor of sessions){
  const role=actor.user.group_code,cache=new Map()
  const workspace=await call(actor,'/decision/workspace');cache.set('/decision/workspace',workspace)
  checks.push({role,path:'/decision/workspace',status:workspace.status,wrapped:workspace.wrapped,
    project_count:workspace.data?.projects?.length || 0})
  const project=workspace.data?.projects?.find(p=>p.id===actor.project_id) || workspace.data?.projects?.[0]
  const pid=project?.id || 0
  for(const screen of manifest.mobile.filter(p=>canVisit(p,actor.user))){
    const path=queryFor(screen,pid)
    if(path && !cache.has(path)){
      const result=await call(actor,path);cache.set(path,result)
      checks.push({role,path,status:result.status,wrapped:result.wrapped,
        rows:Array.isArray(result.data)?result.data.length:(result.data?.items || result.data?.sources || result.data?.projects || []).length})
    }
    const result=cache.get(path)
    pages.push({role,code:screen.code,kind:category(screen),project_id:pid,path,
      state:!path?'local_or_project_selection':result.status===403?'permission_required':result.status===200 && result.wrapped?'connected':'failed'})
  }
  const collab=cache.get('/collaboration') || await call(actor,'/collaboration')
  checks.push({role,path:'/collaboration',status:collab.status,wrapped:collab.wrapped,
    projects:collab.data?.projects?.length || 0,items:collab.data?.items?.length || 0})
  for(const path of ['/miniapp/screens/S02','/projects/999999999/data-context']){
    const result=await call(actor,path)
    checks.push({role,path,status:result.status,wrapped:result.wrapped,expected:path.includes('999999999')?[403,404]:[200]})
  }
  if(pid){
    const reports=cache.get('/projects/'+pid+'/report-suites') || await call(actor,'/projects/'+pid+'/report-suites')
    for(const suite of Array.isArray(reports.data)?reports.data:[]){
      for(const file of suite.files || []){
        if(file.status!=='completed')continue
        const path='/projects/'+pid+'/report-suites/'+suite.id+'/download?file='+file.key+'&preview=false'
        const response=await fetch(base+path,{headers:{Authorization:'Bearer '+actor.token,'X-Tenant-Id':String(actor.current_tenant.id)},signal:AbortSignal.timeout(90000)})
        const bytes=(await response.arrayBuffer()).byteLength
        checks.push({role,path,status:response.status,bytes,expected:[200]})
      }
      break
    }
  }
}
for(const [path,body] of [['/projects',{name:'权限校验'}],['/finance/calculate',{project_id:1}],['/agent/harness',{project_id:1,message:'权限校验'}]]){
  const result=await call(null,path,'POST',body)
  checks.push({role:'unauthenticated',path,status:result.status,expected:[401]})
}
const failures=checks.filter(c=>c.status>=500 || c.expected && !c.expected.includes(c.status))
const summary={date:new Date().toISOString(),registered_pages:manifest.mobile.length+1,
  page_role_checks:pages.length,unique_requests:checks.length,
  states:Object.fromEntries(['connected','local_or_project_selection','permission_required','failed'].map(s=>[s,pages.filter(p=>p.state===s).length])),
  failures,checks,pages}
mkdirSync(output,{recursive:true});writeFileSync(output+'/线上接口验收.json',JSON.stringify(summary,null,2))
console.log(JSON.stringify({registered_pages:summary.registered_pages,unique_requests:checks.length,states:summary.states,failures},null,2))
if(failures.length || pages.some(p=>p.state==='failed'))process.exitCode=1
