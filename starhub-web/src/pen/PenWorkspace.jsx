import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import API from '../api'
import { getAuthHeaders } from '../httpClient'
import { roleMeta } from '../roleConfig'
import manifest from './manifest.json'
import { category, canVisit, displayRows, sourceRows, queryFor, draftKey, validateIntent, financePayload, cleanText } from '../../../ip_actor_uniapp_x/services/domain'
import Home from '../pages/Home'
import BusinessWorkspace from '../pages/BusinessWorkspace'
import BrandWorkspace from '../pages/BrandWorkspace'
import GovernmentWorkspace from '../pages/GovernmentWorkspace'
import InvestorWorkspace from '../pages/InvestorWorkspace'
import ArtistWorkspace from '../pages/ArtistWorkspace'
import AudienceWorkspace from '../pages/AudienceWorkspace'
import UserManagement from '../pages/UserManagement'
import DataConnectorRegistry from '../pages/DataConnectorRegistry'
import DecisionPlatform from '../pages/DecisionPlatform'
import SurveyManagement from '../pages/SurveyManagement'
import ReportSuite from '../components/ReportSuite'
import HarnessChat from '../components/HarnessChat'
import ReactMarkdown from 'react-markdown'
import CollaborationWorkspace from '../pages/CollaborationWorkspace'

const overview={B:BusinessWorkspace,Brand:BrandWorkspace,G:GovernmentWorkspace,Investor:InvestorWorkspace,Artist:ArtistWorkspace,C:AudienceWorkspace}
const homes={B:'B00',Brand:'BR01',G:'G01',Investor:'I01',Artist:'A01',C:'C01',Admin:'AD04'}
const labels={expected_attendance:'预计人数（人）',avg_ticket_price:'平均票价（元）',artist_fee:'艺人费用（元）',venue_cost:'场馆费用（元）',marketing_cost:'宣发费用（元）',production_cost:'制作费用（元）'}
const statusLabels={completed:'已完成',active:'已启用',pending:'待核验',needs_review:'待核验',verified:'已核验',pending_input:'待补齐',failed:'加载失败，请重试',accepted:'已接收',submitted:'待验收'}
function stored(key,fallback) {try{return JSON.parse(localStorage.getItem(key)) || fallback}catch{return fallback}}

export function PenRouteFrame({children,role,path}) {
  const code=routePrototype(path,role)
  const page=manifest.web.find(p=>p.code===code)
  return <div className="pen-route" data-pen-node={page?.id} data-pen-code={page?.code}>
    <div className="pen-route-tools"><span>{page?.title || roleMeta[role]?.title}</span><Link to={'/workbench/'+(code || homes[role])}>展开工作区</Link></div>
    {children}
  </div>
}

export function routePrototype(path,role) {
  const fixed={'/operations/projects':'B01','/operations/tasks':'B10','/operations/surveys':'B09','/operations/decision':'B13','/operations/review':'B24',
    '/partnership/opportunities':'BR02','/partnership/evidence':'BR05','/partnership/valuation':'BR06',
    '/investment/projects':'I02','/investment/safeguards':'I09','/investment/returns':'I07',
    '/city/projects':'G08','/city/review':'G02','/city/impact':'G09','/city/assets':'G06',
    '/performer/profile':'A08','/performer/opportunities':'A02','/performer/community':'A06',
    '/audience/discover':'C10','/audience/reservations':'C12','/audience/plan':'C11','/users':'AD01','/admin/data':'AD02'}
  if(path.startsWith('/workbench/'))return path.split('/')[2]
  return fixed[path] || homes[role]
}

export default function PenWorkspace({role,currentUser,initialCode}) {
  const params=useParams(), navigate=useNavigate(), code=params.code || initialCode || homes[role]
  const screen=manifest.web.find(p=>p.code===code)
  const permitted=canVisit(screen,currentUser), kind=screen ? category(screen) : 'permission'
  const tenant=stored('starhub-tenant',{}), scope=draftKey(currentUser,tenant,'project'), draftScope=draftKey(currentUser,tenant)
  const [projectId,setProjectId]=useState(()=>Number(localStorage.getItem(scope) || 0))
  const [projects,setProjects]=useState([]), [items,setItems]=useState([]), [loadState,setLoadState]=useState('loading'), [error,setError]=useState('')
  const [draft,setDraft]=useState(()=>stored(draftScope,{artist_name:'',city:'',description:'',type:'concert'})), [busy,setBusy]=useState(false), [message,setMessage]=useState(''), [result,setResult]=useState(null)
  const selectedDraftKey=kind==='finance'?draftKey(currentUser,tenant,'finance-'+projectId):draftScope
  const shownDraft=kind==='finance'?stored(selectedDraftKey,{}):draft
  const [assistant,setAssistant]=useState(/D$|F\d+$|V\d+$/.test(code)), sequence=useRef(0), lock=useRef(false)
  const [refresh,setRefresh]=useState(0)
  const headers=()=>getAuthHeaders()
  const choose=id=>{localStorage.setItem(scope,String(id));setProjectId(Number(id));setResult(null);setMessage('')}
  const update=(key,value)=>{if(kind==='finance'){localStorage.setItem(selectedDraftKey,JSON.stringify({...shownDraft,[key]:value}));setDraft(old=>({...old}));return}setDraft(old=>{const next={...old,[key]:value};localStorage.setItem(draftScope,JSON.stringify(next));return next})}
  function applyHarness(target,patch){
    if(role!=='B' || !projectId)return false
    if(target==='finance'){const key=draftKey(currentUser,tenant,'finance-'+projectId);localStorage.setItem(key,JSON.stringify({...stored(key,{}),...patch}))}
    else setDraft(old=>{const next={...old,...patch};localStorage.setItem(draftScope,JSON.stringify(next));return next})
    setAssistant(false);navigate('/workbench/'+(target==='finance'?'B03':'B02'));return true
  }

  useEffect(()=>{
    if(!permitted) return
    let active=true
    if(role==='Admin' || code===homes[role]) {setLoadState('success');return}
    API.get('/decision/workspace',{headers:headers()}).then(response=>{if(active)setProjects(response.data.data.projects || [])})
      .catch(e=>{if(active){setError(e.response?.status===403?'缺少项目访问权限，请联系管理员。':'加载失败，请重试');setLoadState('error')}})
    return()=>{active=false}
  },[role,scope,permitted,refresh,code])
  useEffect(()=>{
    const id=++sequence.current
    setItems([]);setResult(null);setError('');setLoadState('loading')
    if(!permitted){setLoadState('error');return}
    if(code===homes[role]){setLoadState('success');return}
    const path=queryFor(screen,projectId)
    if(!path){setLoadState('success');return}
    API.get(path,{headers:headers()}).then(response=>{
      if(id!==sequence.current)return
      const data=response.data.data
      setItems(['data','judgment'].includes(kind)?sourceRows(data):displayRows(data));setResult(data);setLoadState('success')
    }).catch(e=>{if(id===sequence.current){setError(e.response?.status===403?'缺少项目或数据来源权限，请联系管理员。':'加载失败，请重试');setLoadState('error')}})
    return()=>{sequence.current++}
  },[code,projectId,scope,permitted,refresh])
  async function run(action) {
    if(lock.current)return
    lock.current=true;setBusy(true);setMessage('');setError('')
    try{await action()}catch(e){setError(e.response?.data?.detail && typeof e.response.data.detail==='string'?e.response.data.detail:e.message || '加载失败，请重试')}
    finally{lock.current=false;setBusy(false)}
  }
  function saveIntent(event) {
    event.preventDefault()
    run(async()=>{
      const body=validateIntent(draft), signature=JSON.stringify(body), saved=stored(draftScope+':submitted',null)
      if(saved?.signature===signature){choose(saved.id);navigate('/workbench/B12');return}
      const response=await API.post('/projects',body,{headers:headers()})
      const project=response.data.data
      localStorage.setItem(draftScope+':submitted',JSON.stringify({signature,id:project.id}));choose(project.id);navigate('/workbench/B12')
    })
  }
  function calculate(event){event.preventDefault();run(async()=>{const response=await API.post('/finance/calculate',financePayload(shownDraft,projectId),{headers:headers()});setResult(response.data.data);setMessage('测算结果已返回，需负责人核验。')})}
  const recordRows=kind==='records' && result?.records ? displayRows(result.records) : items
  if(!screen || !permitted)return <section className="pen-glass pen-empty" role="alert"><h2>缺少当前页面权限</h2><p>请联系管理员分配对应角色和项目职责。</p><Link className="button button-secondary" to="/">返回工作区</Link></section>

  let body
  if(code===homes[role] && overview[role]) {const Component=overview[role];body=<Component />}
  else if(code==='B01')body=<Home role="B" currentUser={currentUser}/>
  else if(kind==='users')body=<UserManagement currentUser={currentUser} creationOnly />
  else if(kind==='sources')body=<DataConnectorRegistry />
  else if(code==='B09')body=<SurveyManagement />
  else if(kind==='reports')body=projectId?<ReportSuite key={projectId} projectId={projectId}/>:null
  else if(kind==='intent')body=<section className="pen-glass pen-intent"><h3>说说你的演出想法</h3><p>至少说清一项；其他信息可以留空。</p><form onSubmit={saveIntent}>
    <div className="pen-form-grid"><label>艺人或阵容<input value={draft.artist_name || ''} onChange={e=>update('artist_name',e.target.value)} placeholder="输入艺人或阵容"/></label><label>意向城市<input value={draft.city || ''} onChange={e=>update('city',e.target.value)} placeholder="还没确定可留空"/></label>
    <label>意向场馆<input value={draft.venue || ''} onChange={e=>update('venue',e.target.value)} placeholder="还没确定可留空"/></label><label>演出类型（可选）<select value={draft.type || ''} onChange={e=>update('type',e.target.value)}><option value="">待确定</option><option value="concert">演唱会</option><option value="festival">音乐节</option></select></label><label>演出想法（可选）<textarea value={draft.description || ''} onChange={e=>update('description',e.target.value)} placeholder="已有想法或需核实的问题" /></label></div>
    <p className="pen-muted">先获得资料与下一步，不必现在确认场馆、版权、资金或票务。</p><div className="pen-actionbar"><Link to="/" className="button button-secondary">暂存退出</Link><button className="button button-primary" disabled={busy}>{busy?'正在保存…':'保存意向并看判断'}</button></div>
  </form></section>
  else if(kind==='judgment')body=<div className="pen-panel-grid"><section className="pen-glass"><h3>现在能判断什么？</h3><p>先核验报价、成本和需求依据。资料不足时保留意向，继续比较其他方案。</p><p className="pen-muted">未确认版权与批文时，限制开票和执行；仍可查看资料和补件。</p><Link to="/workbench/B13" className="button button-primary">决定下一步</Link></section><section className="pen-glass"><h3>依据与缺项</h3><p>公开资料需要保留来源与日期。</p><Link className="button button-secondary" to="/workbench/B29">补充关键资料</Link></section>{projectId>0 && <ReportSuite projectId={projectId}/>}</div>
  else if(kind==='next')body=<div className="pen-panel-grid">{[['B29','补充关键资料','我来填，或邀请有权限的成员协作。'],['B17','比较其他方案','查看艺人、城市或场馆的可选资料。'],['B02','先保留意向','稍后再看；已有输入保留。']].map(([target,title,copy])=><section key={target} className="pen-glass"><h3>{title}</h3><p>{copy}</p><Link className="button button-secondary" to={'/workbench/'+target}>继续</Link></section>)}</div>
  else if(kind==='finance' && screen.role==='B')body=<section className="pen-glass"><h3>真实参数测算</h3><form onSubmit={calculate}><div className="pen-form-grid">{Object.entries(labels).map(([key,label])=><label key={key}>{label}<input type="number" min="0" step="1" value={shownDraft[key] ?? ''} onChange={e=>update(key,e.target.value)} placeholder="待补齐"/></label>)}</div><div className="pen-actionbar"><button className="button button-primary" disabled={busy || !projectId}>计算盈亏</button></div></form>{message && <><p>{message}</p><dl className="pen-result">{displayRows([{name:'当前结果',...result}])[0]?.fields.map(f=><div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl></>}</section>
  else if(kind==='tasks')body=role==='B'?<BusinessWorkspace mode="tasks" />:<CollaborationWorkspace role={role} currentUser={currentUser}/>
  else if(['risks','records'].includes(kind) && code!=='B40')body=<DecisionPlatform role={role} mode={role==='B'?/复盘|实绩/.test(screen.title)?'review':'decision':role==='Investor'?'returns':role==='Brand'?'valuation':role==='G'?'assets':role==='Artist'?'community':'plan'} />
  else body=<section className="pen-glass"><div className="panel-heading"><h3>{screen.panels.find(p=>!/[成功已]|暂无|八步/.test(p.title))?.title || '当前记录'}</h3><span className="pen-muted">当前账号的授权范围</span></div>
    {loadState==='loading'?<p role="status" className="pen-empty">正在加载…</p>:!recordRows.length?<p className="pen-empty">暂无记录</p>:<div className="pen-records">{recordRows.map(row=><article key={row.id}><div className="pen-record-head"><strong>{row.title}</strong><span>{statusLabels[row.status] || row.status}</span></div><dl className="pen-result">{row.fields.map(field=><div key={field.label}><dt>{field.label}</dt><dd>{field.label==='状态'?statusLabels[field.value] || field.value:field.value}</dd></div>)}</dl></article>)}</div>}
    {kind==='ticketing' && <p className="pen-muted">实际销量、退款、核销与结算须项目级授权数据和回执。公开搜索资料不能代替实绩。</p>}
  </section>

  return <div className="pen-scene" data-pen-node={screen.id} data-pen-code={code}>
    <div className="pen-scene-heading"><div><span className="eyebrow">{roleMeta[role].label} / {screen.title}</span><h2>{screen.title}</h2><p>围绕当前项目核验资料，完成下一步。</p></div><button className="button button-secondary" onClick={()=>setAssistant(true)}>数据助手</button></div>
    <div className="pen-contextbar"><label>当前项目<select aria-label="当前项目" value={projectId || ''} onChange={e=>choose(e.target.value)}><option value="">请选择项目</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><span className="pen-muted">{tenant.name || '当前客户空间'}</span><button className="button button-secondary" onClick={()=>setRefresh(v=>v+1)}>刷新</button></div>
    {error && <div className="pen-glass pen-error" role="alert">{error} <button className="button button-secondary" onClick={()=>setRefresh(v=>v+1)}>重试</button></div>}
    {!projectId && !['home','overview','intent','next','users','sources'].includes(kind) && <p className="pen-context-note">请先选择有权限的项目。</p>}
    {body}
    {assistant && <div className="pen-assistant-backdrop" onClick={()=>setAssistant(false)}><aside className="pen-assistant" aria-label="数据助手" onClick={e=>e.stopPropagation()}><div className="panel-heading"><h2>数据助手</h2><button className="button button-secondary" onClick={()=>setAssistant(false)}>关闭</button></div>{projectId>0?<HarnessChat key={projectId} projectId={projectId} onApply={role==='B'?applyHarness:undefined}/>:<p className="pen-empty">请先选择项目，再读取已授权资料。</p>}</aside></div>}
  </div>
}
