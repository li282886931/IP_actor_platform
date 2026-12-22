import {useEffect,useRef,useState} from 'react'
import ReactMarkdown from 'react-markdown'
import API from '../api'
import {apiErrorMessage,getAuthHeaders} from '../httpClient'
import {fields,financeFields,intentFields,candidatePatch,readBrowserMedia} from '../../../ip_actor_uniapp_x/services/harness'

export default function HarnessChat({projectId,onApply}) {
  const [question,setQuestion]=useState(''),[file,setFile]=useState(null),[audio,setAudio]=useState(null)
  const [busy,setBusy]=useState(false),[recording,setRecording]=useState(false),[error,setError]=useState('')
  const [turns,setTurns]=useState([]),[candidates,setCandidates]=useState([]),[selected,setSelected]=useState([])
  const [sources,setSources]=useState([]),[applied,setApplied]=useState('')
  const lock=useRef(false),record=useRef(null),mounted=useRef(false),clock=useRef(null)
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;clearTimeout(clock.current);const active=record.current;if(active){active.onstop=null;active.stream.getTracks().forEach(t=>t.stop());if(active.state!=='inactive')active.stop()}}},[])
  async function toggleRecording() {
    if(record.current?.state==='recording'){record.current.stop();return}
    let stream
    try {
      if(!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder)throw new Error('当前浏览器无法录音，可选择现有音频文件')
      stream=await navigator.mediaDevices.getUserMedia({audio:true})
      if(!mounted.current){stream.getTracks().forEach(t=>t.stop());return}
      const recorder=new MediaRecorder(stream), chunks=[]
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      recorder.onstop=()=>{clearTimeout(clock.current);setRecording(false);stream.getTracks().forEach(t=>t.stop())
        const type=recorder.mimeType.split(';')[0], ext=type.endsWith('mp4')?'m4a':type.endsWith('ogg')?'ogg':'webm'
        if(chunks.length)setAudio(new File(chunks,'录音.'+ext,{type}))}
      record.current=recorder;recorder.start();setRecording(true);setError('')
      clock.current=setTimeout(()=>{if(recorder.state==='recording')recorder.stop()},60000)
    }catch(e){stream?.getTracks().forEach(t=>t.stop());setError(e.message || '无法使用麦克风')}
  }
  async function send(e){
    e.preventDefault()
    if(lock.current || recording || !projectId || !(question.trim()||file||audio))return
    lock.current=true;setBusy(true);setError('');setApplied('');setCandidates([]);setSelected([])
    const scope=JSON.stringify(getAuthHeaders())
    try {
      const [attachment,voice]=await Promise.all([file&&readBrowserMedia(file),audio&&readBrowserMedia(audio)])
      if(scope!==JSON.stringify(getAuthHeaders()))return
      const {data:{data}}=await API.post('/agent/harness',{project_id:projectId,message:question.trim(),attachment,audio:voice},{timeout:240000})
      if(!mounted.current || scope!==JSON.stringify(getAuthHeaders()) || data.project_id!==projectId)return
      setSources(data.readings||[])
      setTurns(old=>[...old.slice(-9),{question:question.trim(),transcript:data.transcript,voiceMode:data.voice_mode,attachment:data.attachment,answer:data.answer,warning:data.warning}])
      if(data.answer_mode==='unavailable'){setError('模型未能完成分析，输入仍保留，可重试。');return}
      setCandidates(data.suggestions||[]);setQuestion('');setFile(null);setAudio(null)
    }catch(e){if(mounted.current)setError(apiErrorMessage(e,'研判失败，输入仍保留，可重试。'))}
    finally{lock.current=false;if(mounted.current)setBusy(false)}
  }
  function apply(target){
    const patch=candidatePatch(candidates,target,selected)
    if(Object.keys(patch).length && onApply(target,patch)!==false){
      setSelected([]);setApplied('已填入表单，请核对后再提交。')
    }
  }
  return <section className="panel live-analysis" aria-label="Harness 对话问答" aria-busy={busy}>
    <h3>Harness 对话问答</h3>
    <p>附件由 MCP 提取；数据查询只使用项目授权的 API。</p>
    <div aria-live="polite">{turns.map((turn,index)=><article key={index} className="live-analysis-result">
      {turn.question && <p><strong>你：</strong>{turn.question}</p>}
      {turn.transcript && <p><strong>{turn.voiceMode==='multimodal'?'多模态语音分析':'语音转写'}：</strong>{turn.transcript}</p>}
      {turn.attachment && <p>附件已提取：{turn.attachment.name}{turn.attachment.truncated?'（仅提取部分内容）':''}</p>}
      <ReactMarkdown>{turn.answer || ''}</ReactMarkdown>
      {turn.warning && <p>{turn.warning}</p>}
    </article>)}</div>
    {sources.length>0 && <ul aria-label="Agent API 读取结果">{sources.map(item=><li key={item.name}>{item.name} · {item.status==='needs_review'?'已读取，待核验':'读取失败'}</li>)}</ul>}
    {onApply && candidates.length>0 && <fieldset><legend>核对后回填</legend>
      {candidates.filter(item=>Object.hasOwn(fields,item.field)).map(item=><label key={item.field} className="live-source-choice">
        <input type="checkbox" checked={selected.includes(item.field)} onChange={e=>setSelected(old=>e.target.checked?[...old,item.field]:old.filter(key=>key!==item.field))}/>
        <span>{fields[item.field]}：{item.value}（原话：{item.evidence}）</span>
      </label>)}
      <button type="button" className="button button-secondary" disabled={!selected.some(k=>Object.hasOwn(intentFields,k))} onClick={()=>apply('intent')}>回填意向</button>
      <button type="button" className="button button-secondary" disabled={!selected.some(k=>Object.hasOwn(financeFields,k))} onClick={()=>apply('finance')}>回填测算</button>
    </fieldset>}
    {applied && <p role="status">{applied}</p>}
    <form className="compact-form" onSubmit={send}><fieldset disabled={busy} className="live-analysis-fields">
      <label className="field"><span>问题</span><textarea value={question} maxLength={2000} onChange={e=>setQuestion(e.target.value)}/></label>
      <label className="field"><span>附件（6 MB 以内）</span><input type="file" aria-label="选择附件" accept=".pdf,.docx,.xlsx,.csv,.txt,.md" onChange={e=>{setFile(e.target.files?.[0]||null);e.target.value=''}}/>{file?.name}</label>
      <label className="field"><span>语音文件</span><input type="file" aria-label="选择语音" accept=".wav,.mp3,.m4a,.webm,.ogg" onChange={e=>{setAudio(e.target.files?.[0]||null);e.target.value=''}}/>{audio?.name}</label>
      <button type="button" className="button button-secondary" onClick={toggleRecording}>{recording?'结束录音':'录音'}</button>
      {(file||audio) && <button type="button" className="button button-secondary" onClick={()=>{setFile(null);setAudio(null)}}>清除所选文件</button>}
      <button type="submit" className="button button-primary" disabled={recording||!(question.trim()||file||audio)}>{busy?'正在分析…':'发送'}</button>
    </fieldset></form>
    {error && <p role="alert">{error}</p>}
  </section>
}
