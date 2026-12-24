import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import API from '../api'
import { apiErrorMessage, getAuthHeaders } from '../httpClient'
import design from '../../../ip_actor_uniapp_x/pen/artistEntry.json'
import { applyPayload, cardPayload, cardValue, displayTime, entryRequestKey, filterOpenings, formats, statusText, steps } from '../../../ip_actor_uniapp_x/services/artistEntry'
import './artistEntry.css'

const path = (code, id) => '/workbench/' + code + (id ? '?opening=' + id : '')
const emptyApplication = { available: '', reason: '', share_work: false, consent: false }
function stored(key) { try { return JSON.parse(localStorage.getItem(key)) || null } catch { return null } }
const Action = ({ code, id, children, primary = false }) => <Link className={'button button-' + (primary ? 'primary' : 'secondary')} to={path(code, id)}>{children}</Link>

export default function ArtistEntry({ code, scope }) {
  const [params] = useSearchParams(), id = Number(params.get('opening')) || 0, navigate = useNavigate()
  const storage = 'ruiyin:artist-entry:' + scope
  const [draft, setDraft] = useState(() => stored(storage)), [form, setForm] = useState(emptyApplication)
  const [filters, setFilters] = useState({}), [data, setData] = useState(null), [error, setError] = useState('')
  const [fieldError, setFieldError] = useState(''), [busy, setBusy] = useState(false), [reload, refresh] = useState(0)
  const attempt = useRef(null), lock = useRef(false)
  const index = steps.findIndex(row => row[0] === code), step = steps[index]
  const node = design.web[code], loadKey = code + ':' + id
  const needsData = code !== 'A11', view = data?.key === loadKey ? data : null
  const saveDraft = value => { setDraft(value); value ? localStorage.setItem(storage, JSON.stringify(value)) : localStorage.removeItem(storage) }
  function update(key, value) { saveDraft({ ...values, [key]: value, resume: code }); setFieldError('') }
  useEffect(() => {
    if (!needsData) return
    let active = true
    const controller = new AbortController()
    const get = async route => (await API.get('/artist-entry/' + route, { headers: getAuthHeaders(), signal: controller.signal })).data.data
    const detail = (code === 'A14' || code === 'A15') && id
    Promise.all([
      index >= 0 || code === 'A15' ? get('card') : null,
      code === 'A13' ? get('openings') : detail ? get('openings/' + id) : null,
      code === 'A15' || code === 'A16' || detail ? get('applications') : null,
    ]).then(([record, opening, applications]) => { if (active) setData({key:loadKey,record,opening,applications}) })
      .catch(e => { if (active) setError(apiErrorMessage(e, '加载失败，请重试')) })
    return () => { active = false; controller.abort() }
  }, [needsData, code, id, index, loadKey, reload])
  const values = draft || view?.record?.card || {}
  const previous = view?.applications?.find(row => row.opening_id === id)
  const supplement = previous?.status === 'needs_more' && Date.parse(previous.supplement_until) > Date.now()
  const mayApply = (!previous && view?.opening?.open) || supplement
  const setFilter = (key, value) => setFilters(old => ({ ...old, [key]: value }))
  const setAnswer = (key, value) => setForm(old => ({ ...old, [key]: value }))

  async function write(route, body) {
    if (lock.current) return false
    const signature = JSON.stringify([route, body])
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: entryRequestKey() }
    lock.current = true; setBusy(true); setError('')
    try {
      await API.post('/artist-entry/' + route, { ...body, request_key: attempt.current.key }, { headers: getAuthHeaders() })
      attempt.current = null
      return true
    } catch (e) { setError(apiErrorMessage(e, '保存失败，请重试')); return false }
    finally { lock.current = false; setBusy(false) }
  }
  function move(code, opening) { setError(''); setFieldError(''); navigate(path(code, opening)) }
  async function next(skip = false) {
    try {
      if (index < 4) {
        const value = cardValue(step[1], skip ? '' : values[step[1]])
        saveDraft({ ...values, [step[1]]: value, resume: steps[index + 1][0] })
        move(steps[index + 1][0]); return
      }
      if (await write('card', {card:cardPayload(values), revision:view.record?.revision ?? null})) {
        saveDraft(null); move('A13')
      }
    } catch (e) { setFieldError(e.message) }
  }
  async function send(e) {
    e.preventDefault()
    if (!mayApply) return
    try { if (await write('openings/' + id + '/apply', applyPayload(view.record, form))) { setForm(emptyApplication); move('A16') } }
    catch (e) { setError(e.message) }
  }
  async function withdraw(row) {
    if (await write('openings/' + row.opening_id + '/applications/' + row.id, {
      action:'withdrawn',revision:row.revision,
    })) refresh(n => n + 1)
  }
  const options = <>{formats.map(item => <option key={item}>{item}</option>)}</>
  return <div className="artist-entry" data-pen-code={code} data-pen-node={node.id}>
    <header><Link to="/">返回艺人工作台</Link><h2>{node.title}</h2></header>
    {error && <p role="alert">{error} <button type="button" className="button button-secondary" onClick={() => {setError('');refresh(n=>n+1)}}>刷新记录</button></p>}
    {needsData && !view && !error && <p role="status">正在加载…</p>}
    {code==='A11' && <section className="panel"><h3>先决定你想做什么</h3>
      <p>你可以先看主办方已公开的招募，不用先关联艺人档案或演出项目。准备好投递时，再制作一张演出名片。</p>
      <footer><Action code="A13">先看公开招募</Action><Action code={entryCodeDraft(draft)} primary>{draft?'继续填写名片':'制作我的名片'}</Action></footer>
    </section>}
    {step && view && <section className="panel"><form onSubmit={e=>{e.preventDefault();next()}}>
      <p>第 {index+1} 步 / 共 5 步</p><progress aria-label="填写进度" value={index+1} max={5}/>
      <p>{step[4]}</p>
      {index===4 ? <dl>
        {steps.slice(0,4).map(([target,key,label])=><div key={key}><dt>{label}</dt><dd>{values[key]||'未填写'} <Action code={target}>修改</Action></dd></div>)}
      </dl> : <label>{step[2]}{step[1]==='format'?
        <select value={values.format||''} onChange={e=>update('format',e.target.value)}><option value="">请选择</option>{options}</select> :
        <input value={values[step[1]]||''} maxLength={step[1]==='work_url'?2083:128} placeholder={step[3]} onChange={e=>update(step[1],e.target.value)}/>}</label>}
      {fieldError && <p role="alert">{fieldError}</p>}
      <p>草稿自动保存到此设备，仅自己可查看。</p>
      <footer><Action code={steps[index-1]?.[0]||'A11'}>{index?'上一步':'返回'}</Action>
        {index===3&&<button type="button" className="button button-secondary" onClick={()=>next(true)}>跳过，先完成名片</button>}
        <button className="button button-primary" disabled={busy}>{index===4?'保存名片，去找机会':'下一步'}</button></footer>
    </form></section>}
    {code==='A13' && view && <section className="panel"><h3>正在招募</h3>
      <div className="artist-entry-filters">
        <label>城市<input value={filters.city||''} onChange={e=>setFilter('city',e.target.value)}/></label>
        <label>演出日期<input type="date" value={filters.date||''} onChange={e=>setFilter('date',e.target.value)}/></label>
        <label>演出形式<select value={filters.format||''} onChange={e=>setFilter('format',e.target.value)}><option value="">全部</option>{options}</select></label>
        <label className="artist-entry-check"><input type="checkbox" checked={!!filters.newcomers} onChange={e=>setFilter('newcomers',e.target.checked)}/>接受新人</label>
      </div>
      {filterOpenings(view.opening||[],filters).map(row=><article key={row.id}><h3>{row.title}</h3><p>{row.host} · {row.city} · {displayTime(row.starts_at)}</p><p>报酬：{row.compensation||'主办方未披露'} · 截止：{displayTime(row.deadline_at)}</p><Action code="A14" id={row.id}>查看招募条件</Action></article>)}
      {!filterOpenings(view.opening||[],filters).length&&<p>暂无记录</p>}
      <footer><Action code="A12">调整我的名片</Action><Action code="A16">我的申请</Action></footer>
    </section>}
    {(code==='A14'||code==='A15')&&view&&!view.opening&&<section className="panel"><p>请从招募列表选择一场演出。</p><Action code="A13">返回招募列表</Action></section>}
    {code==='A14' && view?.opening && <section className="panel"><h3>{view.opening.title}</h3>
      <dl>{[['主办方',view.opening.host],['城市及场地',view.opening.city+' · '+(view.opening.venue||'场地待确认')],['演出日期',displayTime(view.opening.starts_at)],['投递截止',displayTime(view.opening.deadline_at)],['演出形式',view.opening.formats.join('、')],['演出时长',view.opening.duration_min ? view.opening.duration_min+' 分钟':'待确认'],['报酬／结算',view.opening.compensation],['交通／住宿',view.opening.logistics],['硬性要求',view.opening.requirements],['加分项',view.opening.bonus]].map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value||'主办方未披露'}</dd></div>)}</dl>
      <a href={view.opening.source_url} target="_blank" rel="noreferrer">查看公开来源</a>
      <footer><Action code="A13">返回招募列表</Action>{mayApply?<Action code="A15" id={id} primary>{supplement?'补充材料':'准备投递'}</Action>:previous?<Action code="A16">查看回执</Action>:<span>招募已截止</span>}</footer>
    </section>}
    {code==='A15' && view?.opening && <section className="panel"><h3>{view.opening.title}</h3><p>收件方：{view.opening.host}。个人电话、身份证明和未选作品不会发送。</p>
      {!view.record ? <Action code="A12" primary>先完成艺人名片</Action> : !mayApply ? <Action code="A16">查看申请状态</Action> : <form onSubmit={send}>
        <p>{view.record.card.name} · {view.record.card.city} · {view.record.card.format}</p>
        {previous?.note&&<p>主办方反馈：{previous.note}</p>}
        <label>可演时段<input required maxLength={128} value={form.available} onChange={e=>setAnswer('available',e.target.value)}/></label>
        <label>适配理由<textarea required maxLength={500} value={form.reason} onChange={e=>setAnswer('reason',e.target.value)}/></label>
        {view.record.card.work_url&&<label className="artist-entry-check"><input type="checkbox" checked={form.share_work} onChange={e=>setAnswer('share_work',e.target.checked)}/>附上名片中的作品链接</label>}
        {view.opening.work_required&&<p>本场需要作品链接。</p>}
        <label className="artist-entry-check"><input type="checkbox" required checked={form.consent} onChange={e=>setAnswer('consent',e.target.checked)}/>同意所选资料仅用于本场选角</label>
        <footer><Action code="A12">返回修改名片</Action><button className="button button-primary" disabled={busy}>确认发送 · 查看回执</button></footer>
      </form>}
    </section>}
    {code==='A16' && view && <section className="panel"><h3>我的申请</h3>
      {!view.applications?.length&&<p>暂无记录</p>}{view.applications?.map(row=><article key={row.id}><h3>{row.title}</h3>
        <p>{statusText[row.status]} · 申请编号 {row.id} · {displayTime(row.sent_at)} · 名片版本 {row.card_revision}</p>
        {row.note&&<p>{row.note}</p>}{row.supplement_until&&<p>补件期限：{displayTime(row.supplement_until)}</p>}
        <footer>{row.status==='delivered'&&<button className="button button-secondary" disabled={busy} onClick={()=>withdraw(row)}>撤回未处理申请</button>}
          {row.status==='needs_more'&&Date.parse(row.supplement_until)>Date.now()&&<Action code="A15" id={row.opening_id}>补充材料</Action>}</footer>
      </article>)}
      <footer><Action code="A13" primary>继续找机会</Action><Action code="A02">查看正式邀请</Action></footer>
    </section>}
  </div>
}

const entryCodeDraft = draft => steps.some(([code])=>code===draft?.resume)?draft.resume:'A12'
