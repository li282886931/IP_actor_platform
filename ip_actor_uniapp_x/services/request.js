import { draftKey } from './domain.js'
import { runtime } from './platform.js'
export const API_BASE='https://ruiyinchang.com/api'
const sessionKeys=['starhub-token','starhub-user','starhub-tenant']
export function session(platform=runtime) {
  return {token:platform.getStorageSync(sessionKeys[0])||'',user:platform.getStorageSync(sessionKeys[1])||null,
    tenant:platform.getStorageSync(sessionKeys[2])||null}
}
export function authHeaders(platform=runtime) {
  const s=session(platform)
  return {'Content-Type':'application/json','X-Client-Source':'mp',
    ...(s.token?{Authorization:'Bearer '+s.token}:{}),...(s.tenant?.id?{'X-Tenant-Id':String(s.tenant.id)}:{})}
}
export function saveSession(result,platform=runtime) {
  if (!result?.token || !result.user?.id || !result.current_tenant?.id) throw new Error('登录响应不完整，请重试。')
  platform.setStorageSync(sessionKeys[0],result.token)
  platform.setStorageSync(sessionKeys[1],result.user)
  platform.setStorageSync(sessionKeys[2],result.current_tenant)
}
export function logout(platform=runtime) { sessionKeys.forEach(k=>platform.removeStorageSync(k)) }
export function request(path,method='GET',data=undefined,platform=runtime) {
  const before=session(platform)
  return new Promise((resolve,reject)=>{
    platform.request({url:API_BASE+path,method,data,header:authHeaders(platform),timeout:/report-suites|agent\/(chat|harness)/.test(path)?300000:30000,
      success(response) {
        const now=session(platform)
        if (now.token!==before.token || now.tenant?.id!==before.tenant?.id) {reject(new Error('账号或空间已切换，请重新加载。'));return}
        const status=response.statusCode, body=response.data
        if (status<200 || status>=300 || body?.code!==0) {
          if (status===401 && !path.startsWith('/auth/')) {logout(platform);platform.reLaunch({url:'/pages/x00/index'})}
          let message=status===403?'缺少当前项目或数据来源权限，请联系管理员。':status===401?'登录已失效，请重新登录。':'加载失败，请重试'
          if (path==='/auth/web-login' && status===401) message=body?.detail==='Invalid captcha'?'验证码错误或已过期，请重试。':'账号或密码错误，请重试。'
          if (typeof body?.detail==='string' && /[\u4e00-\u9fff]/.test(body.detail)) message=body.detail
          const error=new Error(message);error.statusCode=status;reject(error);return
        }
        resolve(body.data)
      }, fail(){reject(new Error('加载失败，请重试'))}
    })
  })
}
export function readDraft(platform=runtime,kind='intent') {const s=session(platform);return platform.getStorageSync(draftKey(s.user,s.tenant,kind)) || {artist_name:'',city:'',type:'concert',description:''}}
export function saveDraft(value,platform=runtime,kind='intent') {const s=session(platform);platform.setStorageSync(draftKey(s.user,s.tenant,kind),value)}
export function contextKey(platform=runtime) { const s=session(platform);return draftKey(s.user,s.tenant,'project') }
export function currentProject(platform=runtime) {return Number(platform.getStorageSync(contextKey(platform))||0)}
export function setProject(id,platform=runtime) {platform.setStorageSync(contextKey(platform),Number(id))}
export function pagePath(code) {const base=code.match(/[A-Z]+\d+/)[0], suffix=code.slice(base.length);return '/pages/'+base.toLowerCase()+(suffix && /^[A-Z]/.test(suffix)?'-'+suffix.toLowerCase():suffix)+'/index'}
export function navigate(code,platform=runtime) {return platform.navigateTo({url:pagePath(code)})}
