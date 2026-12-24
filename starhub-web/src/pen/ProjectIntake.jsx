import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import API from '../api'
import { getAuthHeaders } from '../httpClient'
import { ProjectSteps } from './ProjectOperations'
import { intakeParameters, validateIntent } from '../../../ip_actor_uniapp_x/services/domain'
import { intakeNumericFields, projectTypes } from '../../../ip_actor_uniapp_x/services/harness'

export { projectTypes }
const rights = { pending: '待核对', checking: '清权中', documented: '已取得凭证', not_applicable: '不适用' }
const labels = { city: '城市', venue: '场馆', artist_name: '阵容', schedule: '档期', ...intakeNumericFields }
const operationalNumbers = Object.keys(intakeNumericFields).filter(key=>!['budget_limit','available_funds'].includes(key))

export function projectIntakePayload(draft) {
  const name = draft.name?.trim()
  if (!name) throw new Error('请填写项目名称，或保存草稿。')
  const { type, city, venue, artist_name, schedule } = draft
  const body = { name, type: type || 'concert', city: city?.trim(), venue: venue?.trim(), artist_name: artist_name?.trim(), schedule }
  for (const key of ['artist_id','venue_id']) {
    if (draft[key] == null || draft[key] === '') continue
    const number = Number(draft[key])
    if (!Number.isSafeInteger(number) || number < 0) throw new Error('项目参数须为非负整数。')
    body[key] = number
  }
  return {...body,...intakeParameters(draft)}
}

export function ProjectIntake({ draft, update, save, busy, error, onClose, assistantTrigger, projectId,onVoice }) {
  const dialog = useRef(null)
  const [artists,setArtists]=useState([]),[cities,setCities]=useState([]),[candidateError,setCandidateError]=useState(false),[attempt,setAttempt]=useState(0)
  const [venues,setVenues]=useState([])
  useEffect(()=>{
    let active=true
    setCandidateError(false)
    Promise.allSettled(['/artists','/cities',...(projectId?['/miniapp/screens/S24?project_id='+projectId]:[])].map(path=>API.get(path,{headers:getAuthHeaders()}))).then(results=>{
      if(!active)return
      const rows=result=>result.status==='fulfilled' && Array.isArray(result.value?.data?.data)?result.value.data.data:[]
      setArtists(rows(results[0]));setCities(rows(results[1]));setCandidateError(results.some(r=>r.status==='rejected'))
      setVenues(results[2]?.status==='fulfilled'?results[2].value?.data?.data?.items || []:[])
    })
    return ()=>{active=false}
  },[attempt,projectId])
  useEffect(() => {
    const node = dialog.current
    if (node.showModal) node.showModal()
    else node.setAttribute('open', '')
    return () => { if (node.open) node.close?.() }
  }, [])
  const field = (key, props) => <label>{labels[key]}<input value={draft[key] ?? ''} onChange={e => update(key, e.target.value)} {...props}/></label>
  const options = (legend, key, values, fallback) => <fieldset className="pen-intake-options">
    <legend>{legend}</legend>
    <div>{Object.entries(values).map(([value, label]) => <label key={value}>
      <input type="radio" name={key} checked={(draft[key] || fallback) === value} onChange={() => update(key, value)}/>{label}
    </label>)}</div>
  </fieldset>
  return <dialog ref={dialog} className="pen-intake-dialog" aria-labelledby="pen-intake-title"
    onCancel={e => { e.preventDefault(); if (!busy) onClose() }}>
    <div className="pen-intake-surface">
      <header>
        <div><h2 id="pen-intake-title">新建演唱会项目</h2><p>先录入落地条件，再核对已具备的资源；缺项可保存草稿。</p></div>
        <button type="button" className="pen-assistant-close" aria-label="关闭新建项目" disabled={busy} onClick={onClose}>×</button>
      </header>
      <ProjectSteps current={0}/>
      <button type="button" className="button button-secondary" onClick={onVoice}>语音填写项目</button>
      <form onSubmit={e => { e.preventDefault(); save(projectIntakePayload, 'B27') }}>
        <div className="pen-intake-grid">
          <label>项目名称 *<input autoFocus required value={draft.name || ''} onChange={e => update('name', e.target.value)} placeholder="手填项目名称"/></label>
          {options('项目类型', 'type', projectTypes, 'concert')}
          <label>城市<input list="pen-city-options" value={draft.city || ''} onChange={e=>update('city',e.target.value)} placeholder="点选或手填城市"/><datalist id="pen-city-options">{cities.map(city=><option key={city.id} value={city.name}/>)}</datalist></label>
          <label>场馆<input list="pen-venue-options" value={draft.venue || ''} onChange={e=>{
            const venue=venues.find(v=>v.title===e.target.value)
            update('venue',e.target.value);update('venue_id',venue?.context?.venue_id || '')
            update('venue_capacity',venue?.context?.capacity ?? '')
            if(venue?.context?.city)update('city',venue.context.city)
          }} placeholder="点选或手填场馆，容量待核对"/><datalist id="pen-venue-options">{venues.map(v=><option key={v.id} value={v.title}/>)}</datalist></label>
          <label>阵容<input list="pen-artist-options" value={draft.artist_name || ''} onChange={e=>{update('artist_name',e.target.value);update('artist_id',artists.find(a=>a.name===e.target.value)?.id || '')}} placeholder="点选或手填艺人和嘉宾"/><datalist id="pen-artist-options">{artists.map(artist=><option key={artist.id} value={artist.name}/>)}</datalist></label>
          {field('schedule', { type: 'date' })}
          <label>演出想法（草稿）<textarea value={draft.description||''} onChange={e=>update('description',e.target.value)}/></label>
          <label>进场日期（草稿）<input type="date" value={draft.entry_date || ''} onChange={e=>update('entry_date',e.target.value)}/></label>
          <label>撤场日期（草稿）<input type="date" value={draft.exit_date || ''} onChange={e=>update('exit_date',e.target.value)}/></label>
          <div className="pen-intake-wide pen-intake-tiers"><strong>票档</strong>{(draft.ticket_tiers || []).map((tier,index)=><div key={index}>
            <label>票档名称<input value={tier.name || ''} onChange={e=>update('ticket_tiers',draft.ticket_tiers.map((t,i)=>i===index?{...t,name:e.target.value}:t))}/></label>
            {['price','quantity'].map(key=><label key={key}>{key==='price'?'票价（元）':'张数'}<input type="number" min="0" step="1" required value={tier[key] ?? ''} onChange={e=>update('ticket_tiers',draft.ticket_tiers.map((t,i)=>i===index?{...t,[key]:e.target.value}:t))}/></label>)}
            <button type="button" className="button button-secondary" onClick={()=>update('ticket_tiers',draft.ticket_tiers.filter((_,i)=>i!==index))}>移除票档</button>
          </div>)}<button type="button" className="button button-secondary" onClick={()=>update('ticket_tiers',[...(draft.ticket_tiers || []),{name:'',price:'',quantity:''}])}>添加票档</button></div>
          <details className="pen-intake-wide" open={operationalNumbers.some(key=>draft[key]!=null && draft[key]!=='')}>
            <summary>场馆容量、人数、票价与成本（可选）</summary>
            <div className="pen-intake-grid">{operationalNumbers.map(key=><div key={key}>{field(key,{type:'number',min:0,step:1})}</div>)}</div>
          </details>
          {field('budget_limit', { type: 'number', min: 0, step: 1, placeholder: '仅存入本机草稿' })}
          <div className="pen-intake-wide">{options('版权状态（按本场逐首核对，仅存草稿）', 'copyright_status', rights, 'pending')}</div>
          {field('available_funds', { type: 'number', min: 0, step: 1, placeholder: '实际到账金额' })}
          <p className="pen-muted">预算上限不代表到账；请在落地条件中核对实际凭证。</p>
          <fieldset className="pen-intake-options pen-intake-wide"><legend>已具备条件（本机草稿，需凭证核验）</legend><div>{['报批资料','安全方案','资金凭证','制作方案','履约安排','票务规则'].map(label=><label key={label}><input type="checkbox" checked={Boolean(draft.conditions?.[label])} onChange={e=>update('conditions',{...draft.conditions,[label]:e.target.checked})}/>{label}</label>)}</div></fieldset>
        </div>
        {draft._adopted_sources?.length>0 && <p className="pen-muted">已采用 {draft._adopted_sources.length} 项来源参数；待核验状态保留，保存将更新当前项目版本。</p>}
        {candidateError && <p>候选资料加载失败，请重试 <button type="button" className="button button-secondary" onClick={()=>setAttempt(n=>n+1)}>重试候选资料</button></p>}
        {error && <p role="alert" className="pen-intake-error">{error}</p>}
        <footer>
          <div><strong>核对更多演唱会条件 →</strong><p>报批 · 安全 · 资金 · 制作 · 履约 · 票务</p></div>
          <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>保存草稿</button>
          <button className="button button-primary" disabled={busy}>{busy ? '正在保存…' : '下一步：核对条件'}</button>
        </footer>
      </form>
    </div>
    {assistantTrigger}
  </dialog>
}

export function QuickIntent({ draft, update, save, busy }) {
  return <section className="pen-glass pen-intent"><h3>说说你的演出想法</h3><p>至少说清一项；其他信息可以留空。</p>
    <form onSubmit={e => { e.preventDefault(); save(validateIntent, 'B12') }}>
      <div className="pen-form-grid">
        <label>艺人或阵容<input value={draft.artist_name || ''} onChange={e => update('artist_name', e.target.value)}/></label>
        <label>意向城市<input value={draft.city || ''} onChange={e => update('city', e.target.value)}/></label>
        <label>意向场馆<input value={draft.venue || ''} onChange={e => update('venue', e.target.value)}/></label>
        <label>演出类型<select value={draft.type || 'concert'} onChange={e => update('type', e.target.value)}>
          {Object.entries(projectTypes).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select></label>
        <label>演出想法<textarea value={draft.description || ''} onChange={e => update('description', e.target.value)}/></label>
      </div>
      <div className="pen-actionbar"><Link to="/" className="button button-secondary">暂存退出</Link>
        <button className="button button-primary" disabled={busy}>{busy ? '正在保存…' : '保存意向并看判断'}</button>
      </div>
    </form>
  </section>
}
