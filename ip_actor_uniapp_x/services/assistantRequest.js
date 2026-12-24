import {API_BASE, authHeaders, request, session, logout} from './request.js'
import {runtime} from './platform.js'

// Decode only complete SSE lines: a chunk may end inside a UTF-8 character.
export function eventLines(onEvent) {
  let bytes=[]
  return chunk=>{
    for(const byte of new Uint8Array(chunk)) {
      if(byte!==10){bytes.push(byte);if(bytes.length>1024*1024)throw new Error('返回数据过大，请重试。');continue}
      const line=decodeURIComponent(bytes.map(b=>'%'+b.toString(16).padStart(2,'0')).join('')).trimEnd()
      bytes=[]
      if(line.startsWith('data:'))onEvent(JSON.parse(line.slice(5)))
    }
  }
}

export function assistantRequest(payload,onProgress,platform=runtime,native=null) {
  let task, stopped=false, rejectPending
  const before=session(platform)
  const valid=()=>{const now=session(platform);return before.token===now.token && before.tenant?.id===now.tenant?.id}
  const promise=new Promise((resolve,reject)=>{
    rejectPending=reject
    if(!native?.canIUse?.('request.object.enableChunked')){
      request('/agent/harness','POST',payload,platform,t=>{task=t}).then(resolve,reject);return
    }
    let final, failure
    const consume=eventLines(event=>{
      if(stopped || !valid())return
      if(event.event==='error') failure=new Error(event.message || '分析失败，请重试。')
      else if(event.event==='final')final=event.data
      else if(['tool','progress'].includes(event.event) && typeof event.message==='string')onProgress(event.message)
    })
    task=native.request({url:API_BASE+'/agent/harness',method:'POST',data:payload,timeout:240000,
      header:{...authHeaders(platform),Accept:'text/event-stream'},enableChunked:true,responseType:'arraybuffer',
      success:r=>{
        if(stopped)return
        if(!valid())return reject(new Error('账号或空间已切换，请重新加载。'))
        if(r.statusCode===401){logout(platform);platform.reLaunch({url:'/pages/x00/index'});return reject(new Error('登录已失效，请重新登录。'))}
        if(r.statusCode===403)return reject(new Error('缺少当前项目权限。'))
        if(r.statusCode!==200)return reject(new Error(r.statusCode===413?'文件过大，请缩小后重试。':'提交失败，请检查文件后重试。'))
        if(failure || !final)return reject(failure || new Error('连接中断，未收到完整回答。'))
        resolve(final)
      },fail:()=>reject(new Error('连接失败，请重试。'))})
    task.onChunkReceived(({data})=>{if(!stopped && !failure){try{consume(data)}catch{failure=new Error('回答格式异常，请重试。')}}})
  })
  return {promise,abort(){stopped=true;rejectPending(new Error('已停止等待。'));task?.abort?.()}}
}
