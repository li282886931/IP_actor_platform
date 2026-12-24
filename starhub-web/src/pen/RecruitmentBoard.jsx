import { useEffect, useRef, useState } from 'react'
import API from '../api'
import { apiErrorMessage, getAuthHeaders } from '../httpClient'
import { applicationMatches, applicationTabs, displayTime, entryRequestKey, formats, openingActions, openingFields, openingFlags, openingMatches, openingPayload, openingStatus, openingTabs, reviewPayload, statusText } from '../../../ip_actor_uniapp_x/services/artistEntry'
import manifest from './manifest.json'
import './artistEntry.css'

const board = manifest.web.find(row => row.code === 'B41')
const blank = { formats: [] }
function readDraft(key) { try { return JSON.parse(localStorage.getItem(key)) || blank } catch { return blank } }
function StatusTabs({label, options, value, onChange}) {
  return <footer role="group" aria-label={label}>{options.map(([key,title])=><button type="button" className={'button '+(value===key?'button-primary':'button-secondary')} key={key} aria-pressed={value===key} onClick={()=>onChange(key)}>{title}</button>)}</footer>
}

export default function RecruitmentBoard({ scope, admin = false }) {
  const store = 'ruiyin:recruitment:' + scope
  const [form, setForm] = useState(() => admin ? blank : readDraft(store))
  const [workspace, setWorkspace] = useState(null), [applications, setApplications] = useState(null)
  const [selection, select] = useState(0), [preview, setPreview] = useState(null)
  const [openingTab, setOpeningTab] = useState('all'), [applicationTab, setApplicationTab] = useState('all')
  const [review, setReview] = useState(null), [receipt, setReceipt] = useState(null)
  const [refresh, reload] = useState(0), [error, setError] = useState(''), [inboxError, setInboxError] = useState('')
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false)
  const attempt = useRef(null), lock = useRef(false)
  const chosen = workspace?.openings.find(row => row.id === selection)
  const shownOpenings = workspace?.openings.filter(row=>openingMatches(row,openingTab)) || []
  const shownApplications = applications?.rows.filter(row=>applicationMatches(row,applicationTab)) || []
  const change = (key,value) => setForm(old => {
    const next = { ...old, [key]: value }
    localStorage.setItem(store, JSON.stringify(next))
    return next
  })
  const refreshAll = () => { setError(''); setInboxError(''); reload(n => n + 1) }
  useEffect(() => {
    const controller = new AbortController()
    API.get('/artist-entry/manage/openings', { headers: getAuthHeaders(), signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setWorkspace(result.data.data) })
      .catch(e => { if (!controller.signal.aborted) setError(apiErrorMessage(e, '加载失败，请重试')) })
    return () => controller.abort()
  }, [refresh, scope])
  const inboxKey = chosen ? chosen.id + ':' + refresh : ''
  useEffect(() => {
    if (!inboxKey || admin) return
    const controller = new AbortController()
    API.get('/artist-entry/openings/' + selection + '/applications', { headers: getAuthHeaders(), signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setApplications({ key: inboxKey, rows: result.data.data }) })
      .catch(e => { if (!controller.signal.aborted) setInboxError(apiErrorMessage(e, '加载失败，请重试')) })
    return () => controller.abort()
  }, [inboxKey, selection, admin])
  async function send(path, payload, confirmation) {
    if (lock.current) return false
    const signature = JSON.stringify([path,payload])
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: entryRequestKey() }
    lock.current = true; setBusy(true); setError(''); setMessage('')
    try {
      await API.post('/artist-entry/' + path, { ...payload, request_key: attempt.current.key }, { headers: getAuthHeaders() })
      attempt.current = null
      setMessage(confirmation); refreshAll(); return true
    } catch (e) { setError(apiErrorMessage(e, '加载失败，请重试')); return false }
    finally { lock.current = false; setBusy(false) }
  }
  async function submit(event) {
    event.preventDefault()
    try {
      if (await send('openings', openingPayload(form), '已提交核验；通过后才会公开。')) {
        setForm(blank); localStorage.removeItem(store); setPreview(null)
      }
    } catch (e) { setError(e.message) }
  }
  async function respond(event) {
    event.preventDefault()
    try {
      const { row, action, note, until } = review
      if (await send('openings/' + selection + '/applications/' + row.id, reviewPayload(action,row.revision,note,until), '已更新艺人回执。')) setReview(null)
    } catch (e) { setError(e.message) }
  }
  return <div className="artist-entry recruitment-board pen-scene" data-pen-code={admin ? undefined : 'B41'} data-pen-node={admin ? undefined : board.id}>
    <header><span className="eyebrow">{admin ? '当前空间 · 管理员' : '主办方 · 公开招募'}</span><h2>{admin ? '核验公开招募' : '把一个演出需求开放给新人'}</h2>
      <p>{admin ? '核对来源和公开简章后再公开。' : '只公开招募简章。投递或收到邀请都不会获得项目权限。'}</p></header>
    {error && <p role="alert">{error} <button onClick={refreshAll}>重试读取</button></p>}
    {message && <p role="status">{message}</p>}
    {!workspace ? !error && <p>正在加载…</p> : <>
      {!admin && <section className="panel"><h3>发布前</h3><p>先填写公开简章并交管理员核验。公开后可暂停或结束招募。</p>
        {workspace.projects.length ? <form onSubmit={submit}>
          <label>管理项目<select required value={form.project_id || ''} onChange={e => change('project_id',e.target.value)}><option value="">选择项目</option>{workspace.projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
          <div className="artist-entry-filters">{openingFields.map(([key,label,type,required]) => <label key={key}>{label}<input type={type} required={required} value={form[key] || ''} onChange={e => change(key,e.target.value)} /></label>)}</div>
          <fieldset><legend>演出形式</legend>{formats.map(value => <label className="artist-entry-check" key={value}><input type="checkbox" checked={form.formats.includes(value)} onChange={e => change('formats',e.target.checked ? [...form.formats,value] : form.formats.filter(f=>f!==value))}/>{value}</label>)}</fieldset>
          {openingFlags.map(([key,label])=><label className="artist-entry-check" key={key}><input type="checkbox" checked={!!form[key]} onChange={e=>change(key,e.target.checked)}/>{label}</label>)}
          <footer><button type="submit" className="button button-primary" disabled={busy}>提交核验</button><button type="button" className="button button-secondary" onClick={()=>setPreview(form)}>预览公开招募</button></footer>
        </form> : <p>暂无记录。请联系管理员核对项目管理权限。</p>}
      </section>}
      <section className="panel"><h3>{admin ? '待核验简章' : '招募工作台'}</h3>
        {!admin && <StatusTabs label="招募状态" options={openingTabs} value={openingTab} onChange={setOpeningTab}/>}
        {!shownOpenings.length && <p>暂无记录</p>}
        {shownOpenings.map(row => <article key={row.id}><strong>{row.title} · {openingStatus[row.status]}</strong>
          <footer><button onClick={()=>setPreview(row)}>预览公开招募</button>
          {admin ? <button disabled={busy} onClick={()=>send('openings/'+row.id+'/approve',{},'简章已公开。')}>核验并公开</button> : <>
            <button aria-pressed={selection===row.id} onClick={()=>{select(row.id);setApplicationTab('all');setInboxError('');setReview(null);setReceipt(null)}}>处理收到的申请</button>
            {openingActions(row.status).map(([action,label])=><button key={action} disabled={busy} onClick={()=>send('manage/openings/'+row.id,{action,revision:row.revision},label+'成功。')}>{label}</button>)}
          </>}</footer></article>)}
      </section>
      {preview && <section className="panel" aria-label="公开简章预览"><header><h3>公开简章预览</h3><button onClick={()=>setPreview(null)}>关闭预览</button></header>
        <dl>{openingFields.filter(([key])=>preview[key]).map(([key,label,type])=><div key={key}><dt>{label}</dt><dd>{type==='datetime-local'?displayTime(preview[key]):type==='url'&&/^https?:\/\//i.test(preview[key])?<a href={preview[key]} target="_blank" rel="noreferrer">{preview[key]}</a>:preview[key]}</dd></div>)}
          <div><dt>演出形式</dt><dd>{preview.formats?.join('、') || '待填写'}</dd></div>{openingFlags.map(([key,label])=><div key={key}><dt>{label}</dt><dd>{preview[key]?'是':'否'}</dd></div>)}</dl>
      </section>}
      {chosen && !admin && <section className="panel"><h3>处理收到的申请 · {chosen.title}</h3><p>只显示艺人主动发送的资料。邀请只更新回执。</p>
        <StatusTabs label="申请状态" options={applicationTabs} value={applicationTab} onChange={setApplicationTab}/>
        {inboxError ? <p role="alert">{inboxError} <button onClick={refreshAll}>重试</button></p> : applications?.key!==inboxKey ? <p>正在加载…</p> : <>
          {!shownApplications.length && <p>暂无记录</p>}
          {shownApplications.map(row=><article key={row.id}><strong>{row.card.name} · {statusText[row.status]}</strong><p>{row.card.city} · {row.card.format} · {row.available}</p><p>{row.reason}</p>
            {row.card.work_url && <a href={row.card.work_url} target="_blank" rel="noreferrer">查看已分享作品</a>}
            <footer><button onClick={()=>setReceipt(row)}>查看艺人收到的回执</button>
            {['delivered','viewed','needs_more'].includes(row.status)&&['viewed','needs_more','invited','declined'].filter(a=>a!==row.status).map(action=><button key={action} disabled={busy} onClick={()=>setReview({row,action,note:'',until:''})}>{({viewed:'标记已查看',needs_more:'请求补件',invited:'发出邀请',declined:'标记未入选'})[action]}</button>)}</footer></article>)}
        </>}
        {review && <form onSubmit={respond}><label>处理说明<textarea value={review.note} onChange={e=>setReview({...review,note:e.target.value})} /></label>
          {review.action==='needs_more'&&<label>补件截止<input type="datetime-local" required value={review.until} onChange={e=>setReview({...review,until:e.target.value})}/></label>}
          <footer><button className="button button-primary" disabled={busy}>确认处理</button><button type="button" onClick={()=>setReview(null)}>取消</button></footer></form>}
        {receipt && <article><h4>艺人回执</h4><p>{statusText[receipt.status]} · {displayTime(receipt.sent_at)}</p>{receipt.note&&<p>{receipt.note}</p>}<button onClick={()=>setReceipt(null)}>关闭回执</button></article>}
      </section>}
    </>}
  </div>
}
