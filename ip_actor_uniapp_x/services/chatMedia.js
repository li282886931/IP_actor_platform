import {MAX_MEDIA,readBrowserMedia} from './harness.js'

export function chooseAttachment() {
  // #ifdef MP-WEIXIN
  return new Promise((resolve,reject)=>uni.chooseMessageFile({
    count:1,type:'file',extension:['pdf','docx','xlsx','csv','txt','md'],
    success:response=>{const item=response.tempFiles[0];readNative(item.path,item.name,item.size).then(resolve,reject)},
    fail:error=>{if(String(error.errMsg).includes('cancel'))resolve(null);else reject(new Error('未能选择附件'))}
  }))
  // #endif
  // #ifdef H5
  return pickBrowser('.pdf,.docx,.xlsx,.csv,.txt,.md')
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
  return pickBrowser('audio/*,.wav,.mp3,.m4a,.webm,.ogg')
  // #endif
}

export function stopVoice(cancel=false) {
  if(!pending)return
  if(cancel){pending.resolve(null);pending=null}
  recorder?.stop()
}
