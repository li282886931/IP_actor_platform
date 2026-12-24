import {useEffect,useId,useRef,useState} from 'react'
import ReactMarkdown from 'react-markdown'
import {apiErrorMessage,getAuthHeaders} from '../httpClient'
import {runHarnessStream} from '../harnessStream'
import {MAX_MEDIA,fields,financeFields,intentFields,intakeFields,candidatePatch,candidateValue,readBrowserMedia} from '../../../ip_actor_uniapp_x/services/harness'

const attachmentTypes='.pdf,.docx,.xlsx,.csv,.txt,.md', audioTypes='.wav,.mp3,.m4a,.webm,.ogg'
const icons={
  attach:'M9 14.5 16 7.4a2.1 2.1 0 0 1 3 3l-8.2 8.2a4 4 0 0 1-5.7-5.7l8.2-8.2',
  mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6',
  close:'m6 6 12 12M18 6 6 18',
}
function Icon({name}) {
  return <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>
}

export default function HarnessChat({projectId=null,onApply,intake=false}) {
  const shortcutHint=useId()
  const [question,setQuestion]=useState(''),[file,setFile]=useState(null),[audio,setAudio]=useState(null)
  const [busy,setBusy]=useState(false),[recording,setRecording]=useState(false),[error,setError]=useState('')
  const [turns,setTurns]=useState([]),[candidates,setCandidates]=useState([]),[selected,setSelected]=useState([])
  const [sources,setSources]=useState([]),[applied,setApplied]=useState(''),[stopped,setStopped]=useState(false)
  const request=useRef(null),record=useRef(null),cancelled=useRef(false),starting=useRef(false),mounted=useRef(false),clock=useRef(null),scroll=useRef(null),turnId=useRef(0)
  const draft=useRef({projectId,question,file,audio})
  useEffect(()=>{draft.current={projectId,question,file,audio}},[projectId,question,file,audio])
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;request.current?.controller.abort();clearTimeout(clock.current);const active=record.current;if(active){active.onstop=null;active.stream.getTracks().forEach(t=>t.stop());if(active.state!=='inactive')active.stop()}}},[])
  useEffect(()=>{if(turns.length && scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight},[turns])
  function chooseFile(item,type){
    if(!item)return
    const accepted=type==='attachment'?attachmentTypes:audioTypes
    if(!accepted.split(',').some(ext=>item.name.toLowerCase().endsWith(ext))){setError('不支持此文件格式，请重新选择。');return}
    if(!item.size || item.size>MAX_MEDIA){setError('请选择 6 MB 以内的非空文件。');return}
    setError('');(type==='attachment'?setFile:setAudio)(item)
  }
  async function toggleRecording() {
    if(record.current){if(record.current.state==='recording')record.current.stop();return}
    if(starting.current || request.current)return
    starting.current=true
    const scope=JSON.stringify(getAuthHeaders())
    const isCurrent=()=>mounted.current && draft.current.projectId===projectId && scope===JSON.stringify(getAuthHeaders())
    let stream
    try {
      if(!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder)throw new Error('当前浏览器无法录音，可选择现有音频文件')
      stream=await navigator.mediaDevices.getUserMedia({audio:true})
      if(!isCurrent()){stream.getTracks().forEach(t=>t.stop());return}
      const recorder=new MediaRecorder(stream), chunks=[]
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      recorder.onstop=()=>{
        clearTimeout(clock.current)
        stream.getTracks().forEach(t=>t.stop())
        record.current=null
        if(!mounted.current)return
        setRecording(false)
        if(!isCurrent()||cancelled.current)return
        const type=(recorder.mimeType || chunks[0]?.type || 'audio/webm').split(';')[0]
        const ext=type.endsWith('mp4')?'m4a':type.endsWith('ogg')?'ogg':'webm'
        const voice=new File(chunks,'录音.'+ext,{type})
        if(!voice.size){setError('未录到声音，请重新录音。');return}
        if(voice.size>MAX_MEDIA){setError('录音超过 6 MB，请缩短录音后重试。');return}
        if(intake)void send({...draft.current,audio:voice})
        else setAudio(voice)
      }
      cancelled.current=false;record.current=recorder;recorder.start();setRecording(true);setError('')
      clock.current=setTimeout(()=>{if(recorder.state==='recording')recorder.stop()},60000)
    }catch(e){
      record.current=null
      stream?.getTracks().forEach(t=>t.stop())
      if(isCurrent())setError(e.message || '无法使用麦克风')
    }finally{starting.current=false}
  }
  function cancelRecording(){if(record.current?.state==='recording'){cancelled.current=true;record.current.stop()}}
  function updateTurn(id, change){
    setTurns(turns=>turns.map(turn=>turn.id===id ? {...turn,...change(turn)} : turn))
  }
  async function send({projectId,question,file,audio}, retryId){
    if(request.current || record.current || starting.current || !(question.trim()||file||audio))return
    const controller=new AbortController()
    const id=retryId ?? ++turnId.current
    const snapshot={projectId,question,file,audio}
    request.current={controller,id,snapshot}
    const pending={id,question:question.trim(),attachmentName:file?.name,audioName:audio?.name,progress:[],status:'pending'}
    if(retryId)updateTurn(id,()=>({...pending,answer:null,warning:null,retry:null,transcript:null,attachment:null}))
    else {
      setTurns(turns=>[...turns.slice(-9),pending])
      setQuestion('');setFile(null);setAudio(null)
    }
    setBusy(true);setError('');setApplied('');setStopped(false);setSources([]);setCandidates([]);setSelected([])
    const headers=getAuthHeaders(), scope=JSON.stringify(headers)
    const active=()=>!controller.signal.aborted && mounted.current && draft.current.projectId===projectId && scope===JSON.stringify(getAuthHeaders())
    try {
      const [attachment,voice]=await Promise.all([file&&readBrowserMedia(file),audio&&readBrowserMedia(audio)])
      if(!active())return
      const data=await runHarnessStream({project_id:projectId,...(intake?{purpose:'project_intake'}:{}),message:question.trim(),attachment,audio:voice},{
        headers,signal:controller.signal,onProgress:event=>{
          if(active())updateTurn(id,turn=>({progress:[...turn.progress,event]}))
        },
      })
      if(!active())return
      if(data.project_id!==projectId)throw new Error('返回的项目不匹配。')
      setSources(data.readings||[])
      const failed=data.answer_mode==='unavailable'
      updateTurn(id,()=>({transcript:data.transcript,voiceMode:data.voice_mode,attachment:data.attachment,answer:data.answer,warning:data.warning,
        status:failed?'failed':'done',retry:failed?snapshot:null,failure:failed?'模型未能完成分析，可重试这条消息。':null}))
      if(!failed){setCandidates(data.suggestions||[]);if(intake)setSelected((data.suggestions||[]).map(x=>x.field))}
    }catch(e){if(active())updateTurn(id,()=>({status:'failed',retry:snapshot,failure:apiErrorMessage(e,'研判失败，请重试这条消息。')}))}
    finally{if(request.current?.controller===controller){request.current=null;if(mounted.current)setBusy(false)}}
  }
  function stop(){
    const current=request.current
    if(!current)return
    current.controller.abort();request.current=null;setBusy(false);setStopped(true)
    updateTurn(current.id,()=>({status:'stopped',retry:current.snapshot}))
  }
  function apply(target){
    const patch=candidatePatch(candidates,intake && target==='intent'?'intake':target,selected)
    if(Object.keys(patch).length && onApply(target,patch)!==false){
      setSelected([]);setApplied('已填入表单，请核对后再提交。')
    }
  }
  return <section className="harness-chat" aria-label={projectId?"项目问答":"通用问答"}>
    <div className="harness-scroll" ref={scroll}>
    <p className="harness-scope">{intake?'可以一起说出项目名、演出类型、艺人、城市、场馆、具体日期、预计人数、票档和费用。票档请说清单价和张数；识别后可逐项核对再填入。':projectId?'项目资料 · 根据授权范围读取':'通用问答 · 可直接提问、上传自己的附件或录音，不读取项目资料。'}</p>
    <p role="status" className="harness-status">处理状态 <strong>{recording?'正在录音':busy?'正在核验资料…':stopped?'已停止等待':error||turns.at(-1)?.status==='failed'?'请检查输入或重试':turns.length?'已返回结果':'等待提问'}</strong></p>
    <div aria-live="polite">
    {!turns.length && <section className="harness-card"><h3>正式结果 · 证据与缺项</h3><p>输入想核验的问题，也可以提交附件或语音。</p></section>}
    {turns.map(turn=><article key={turn.id} className="harness-turn">
      {turn.question && <p className="harness-question"><strong>你：</strong>{turn.question}</p>}
      {(turn.attachmentName || turn.audioName) && <p className="harness-question">{[turn.attachmentName && `附件：${turn.attachmentName}`, turn.audioName && `语音：${turn.audioName}`].filter(Boolean).join(' · ')}</p>}
      {turn.progress.length>0 && <div className="harness-card harness-progress"><h3>执行进度</h3>
        <ol>{turn.progress.map((step,index)=><li key={index}>{step.type==='tool' && <strong>工具 · </strong>}{step.message}</li>)}</ol>
      </div>}
      {turn.status==='pending' && !turn.progress.length && <p className="harness-question">正在提交消息…</p>}
      {(turn.answer || turn.transcript || turn.attachment) && <div className="harness-card"><h3>正式结果 · 证据与缺项</h3>
      {turn.transcript && <p><strong>{turn.voiceMode==='multimodal'?'多模态语音分析':'语音转写'}：</strong>{turn.transcript}</p>}
      {turn.attachment && <p>附件已提取：{turn.attachment.name}{turn.attachment.truncated?'（仅提取部分内容）':''}</p>}
      <ReactMarkdown>{turn.answer || ''}</ReactMarkdown>
      {turn.warning && <p>{turn.warning}</p>}
      </div>}
      {turn.status==='stopped' && <p className="harness-question">已停止等待。</p>}
      {turn.failure && turn.status==='failed' && <p className="harness-error" role="alert">{turn.failure}</p>}
      {turn.retry && <button type="button" className="button button-secondary" disabled={busy||recording} onClick={()=>send(turn.retry,turn.id)}>重试这条消息</button>}
    </article>)}</div>
    <section className="harness-card"><h3>来源与核验状态</h3>
      {sources.length>0 ? <ul aria-label="已授权数据来源">{sources.map((item,index)=><li key={index}>{item.name} · {item.status==='needs_review'?'已读取，待核验':'读取失败'}</li>)}</ul> : <p>暂无记录</p>}
    </section>
    {onApply && candidates.length>0 && <fieldset className="harness-card harness-candidates"><legend>下一步 · 核对后回填</legend>
      {candidates.filter(item=>Object.hasOwn(fields,item.field)).map(item=><label key={item.field} className="harness-candidate">
        <input type="checkbox" checked={selected.includes(item.field)} onChange={e=>setSelected(old=>e.target.checked?[...old,item.field]:old.filter(key=>key!==item.field))}/>
        <span>{fields[item.field]}：{candidateValue(item)}（原话：{item.evidence}）</span>
      </label>)}
      <div className="harness-actions">
        <button type="button" className="button button-secondary" disabled={!selected.some(k=>Object.hasOwn(intake?intakeFields:intentFields,k))} onClick={()=>apply('intent')}>{intake?'填入项目表单':'回填意向'}</button>
        {!intake&&<button type="button" className="button button-secondary" disabled={!selected.some(k=>Object.hasOwn(financeFields,k))} onClick={()=>apply('finance')}>回填测算</button>}
      </div>
    </fieldset>}
    {applied && <p role="status">{applied}</p>}
    </div>
    <form className="harness-composer" onSubmit={e=>{e.preventDefault();void send({projectId,question,file,audio})}}>
      {error && <p role="alert" className="harness-error">{error}</p>}
      <p className="harness-composer-label">文字输入 · 文件附件 · 语音输入</p>
      <label className="harness-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{
        e.preventDefault()
        if(busy || recording)return
        if(e.dataTransfer.files.length>1){setError('每次请选择一个附件。');return}
        chooseFile(e.dataTransfer.files[0],'attachment')
      }}>
        <Icon name="attach"/><span>拖入文件到这里，或点击选择附件</span>
        <input className="harness-file" type="file" aria-label="选择附件" accept={attachmentTypes} disabled={busy||recording} onChange={e=>{chooseFile(e.target.files?.[0],'attachment');e.target.value=''}}/>
      </label>
      <textarea aria-label="问题" aria-describedby={shortcutHint} value={question} maxLength={2000} disabled={busy} placeholder="输入问题…" onChange={e=>setQuestion(e.target.value)} onKeyDown={e=>{
        if(e.key!=='Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode===229)return
        e.preventDefault()
        if(!e.repeat)void send({projectId,question,file,audio})
      }}/>
      <p id={shortcutHint} className="harness-shortcut">回车发送，Shift + 回车换行</p>
      <div className="harness-media">
        {[['附件',file,setFile],['语音',audio,setAudio]].filter(([,item])=>item).map(([label,item,clear])=>
          <div className="harness-file-chip" key={label}><span>{label}：{item.name}</span><button type="button" aria-label={`移除${label}`} disabled={busy||recording} onClick={()=>clear(null)}><Icon name="close"/></button></div>)}
        {!file && !audio && <span>单个文件 6 MB 以内 · PDF、Word、表格或文本</span>}
        <label className="harness-audio-upload"><span>选择语音文件</span><input className="harness-file" type="file" aria-label="选择语音" accept={audioTypes} disabled={busy||recording} onChange={e=>{chooseFile(e.target.files?.[0],'audio');e.target.value=''}}/></label>
      </div>
      <div className="harness-actions harness-submit">
        <button type="button" className="button button-secondary harness-mic" aria-label={recording?(intake?'结束录音并识别':'结束录音'):'录音'} aria-pressed={recording} disabled={busy} onClick={toggleRecording}><Icon name="mic"/></button>
        <button type="submit" className="button button-primary" disabled={busy||recording||!(question.trim()||file||audio)}>{busy?'正在分析…':'发送'}</button>
        <button type="button" className="button button-secondary" disabled={!busy&&!recording} onClick={recording?toggleRecording:stop}>{recording?(intake?'停止并识别':'停止录音'):'停止'}</button>
        {recording && <button type="button" className="button button-secondary" onClick={cancelRecording}>取消录音</button>}
      </div>
    </form>
  </section>
}
