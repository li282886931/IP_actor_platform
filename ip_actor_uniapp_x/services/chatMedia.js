import {MAX_MEDIA,readBrowserMedia} from './harness.js'

export function chooseAttachment(audio=false) {
  const extensions=audio?['wav','mp3','m4a','webm','ogg']:['pdf','docx','xlsx','csv','txt','md']
  // #ifdef MP-WEIXIN
  return new Promise((resolve,reject)=>uni.chooseMessageFile({
    count:1,type:'file',extension:extensions,
    success:response=>{const item=response.tempFiles?.[0];if(!item){resolve(null);return}
      if(!extensions.includes(String(item.name).toLowerCase().split('.').pop())){reject(new Error('不支持此文件格式，请重新选择。'));return}
      readNative(item.path,item.name,item.size).then(resolve,reject)},
    fail:error=>{if(String(error.errMsg).includes('cancel'))resolve(null);else reject(new Error('未能选择附件'))}
  }))
  // #endif
  // #ifdef H5
  return pickBrowser(extensions.map(ext=>'.'+ext).join(','))
  // #endif
}

function pickBrowser(accept) {
  return new Promise((resolve,reject)=>{
    const input=document.createElement('input');input.type='file';input.accept=accept
    input.onchange=()=>input.files?.[0]?readBrowserMedia(input.files[0]).then(resolve,reject):resolve(null)
    input.oncancel=()=>resolve(null)
    input.click()
  })
}

function readNative(path,name,size) {
  if(size>MAX_MEDIA)return Promise.reject(new Error('请选择 6 MB 以内的文件'))
  return new Promise((resolve,reject)=>uni.getFileSystemManager().readFile({filePath:path,encoding:'base64',
    success:response=>{const data=String(response.data || '');if(!data || data.length>Math.ceil(MAX_MEDIA/3)*4)reject(new Error('请选择 6 MB 以内的文件'));else resolve({name,data})},
    fail:()=>reject(new Error('文件读取失败'))
  }))
}

let recorder=null, pending=null
// #ifdef H5
// H5 and native both resolve after stop; cancelling also releases a pending mic grant.
let webRecording=null
async function browserVoice(){
  if(!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder==='undefined')return pickBrowser('audio/*,.wav,.mp3,.m4a,.webm,.ogg')
  if(webRecording)throw new Error('正在录音')
  const state={stream:null,mic:null,stopped:false,cancelled:false};webRecording=state
  let timer
  try {
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});state.stream=stream
    if(state.stopped)return null
    const mic=new MediaRecorder(stream),chunks=[];state.mic=mic
    const file=await new Promise((resolve,reject)=>{
      mic.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      mic.onerror=()=>reject(new Error('录音失败，请重试或选择语音文件'))
      mic.onstop=()=>{if(state.cancelled){resolve(null);return}
        const mime=mic.mimeType||chunks[0]?.type||'audio/webm'
        resolve(new File(chunks,'录音.'+(/mp4/.test(mime)?'m4a':/ogg/.test(mime)?'ogg':'webm'),{type:mime}))}
      mic.start();timer=setTimeout(()=>{if(mic.state==='recording')mic.stop()},60000)
    })
    return file?await readBrowserMedia(file):null
  }finally{clearTimeout(timer);state.stream?.getTracks().forEach(t=>t.stop());if(webRecording===state)webRecording=null}
}
// #endif
export function recordVoice() {
  // #ifdef MP-WEIXIN
  if(!recorder){
    recorder=uni.getRecorderManager()
    recorder.onStop(response=>{const current=pending;pending=null;if(current)readNative(response.tempFilePath,'录音.mp3',response.fileSize).then(current.resolve,current.reject)})
    recorder.onError(()=>{const current=pending;pending=null;current?.reject(new Error('录音失败，请检查麦克风权限'))})
  }
  return new Promise((resolve,reject)=>{
    if(pending){reject(new Error('正在录音'));return}
    pending={resolve,reject}
    try{recorder.start({format:'mp3',duration:60000,sampleRate:16000,numberOfChannels:1,encodeBitRate:48000})}
    catch{pending=null;reject(new Error('录音启动失败'))}
  })
  // #endif
  // #ifdef H5
  return browserVoice()
  // #endif
}

export function stopVoice(cancel=false) {
  // #ifdef H5
  if(webRecording){webRecording.stopped=true;webRecording.cancelled=cancel;if(webRecording.mic?.state==='recording')webRecording.mic.stop();return}
  // #endif
  if(!pending)return
  if(cancel){pending.resolve(null);pending=null}
  recorder?.stop()
}
