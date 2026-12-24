import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useParams } from 'react-router-dom'
import API from '../api'
import { getAuthHeaders } from '../httpClient'
import { roleMeta } from '../roleConfig'
import manifest from './manifest.json'
import { baseCode, category, canVisit, displayRows, sourceRows, queryFor, draftKey, financePayload } from '../../../ip_actor_uniapp_x/services/domain'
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
import {mergeIntentInput} from '../../../ip_actor_uniapp_x/services/harness'
import { AssistantDrawer, AssistantTab } from '../components/DataAssistant'
import ProjectOperations, { ProjectActivity, ProjectSteps } from './ProjectOperations'
import { SourceReviewBoard, ArtistMaterialsBoard, InvestorOverviewBoard } from './RoleBoards'
import TicketScenarios from './TicketScenarios'
import CollaborationWorkspace from '../pages/CollaborationWorkspace'
import { ProjectIntake, QuickIntent } from './ProjectIntake'
import ProjectOverview from './ProjectOverview'
import ProjectGuide from './ProjectGuide'
import { ProjectConditions, ProjectSourceReview } from './ProjectSourceReview'
import ProjectGaps from './ProjectGaps'

const overview={Organizer:BusinessWorkspace,Brand:BrandWorkspace,Government:GovernmentWorkspace,Investor:InvestorWorkspace,Artist:ArtistWorkspace,Audience:AudienceWorkspace}
const homes={Organizer:'B00',Brand:'BR01',Government:'G01',Investor:'I01',Artist:'A01',Audience:'C01',Admin:'AD04'}
const layouts = {
  B00: ['主办方经营工作台', '先处理当前项目的下一步，再查看跨项目进度。'],
  B01: ['项目运营', '查看项目、待处理风险和当前测算版本。'],
  B02: ['项目运营', '先建档案，再核对可用于测算的资料。'],
  B03: ['票档与三情景测算'],
  B11: ['项目评估指引与资料回填', '选择项目后读取已授权资料，复核后再回填。'],
  B12: ['数据读取与确认回填', '逐项核对来源和口径，仅采用符合本场实际的资料。'],
  B27: ['演唱会落地条件核对', '对照已录入的资料，继续核对实际值与凭证。'],
  B29: ['本场缺项与关联待办', '确认本场缺项，核对负责人并保存协作草稿。'],
  AD01: ['创建角色账号'], AD05: ['来源核验与案例艺人资料'], A08: ['艺人资料作品与粉丝活动'], I01: ['资方概览'],
}
const boardBindings = {
  B10: [BusinessWorkspace, 'tasks'],
  BR02: [BrandWorkspace, 'opportunities'], BR03: [BrandWorkspace, 'draft'], BR04: [BrandWorkspace, 'receipt'],
  BR05: [BrandWorkspace, 'evidence'], BR06: [BrandWorkspace, 'valuation'], BR07: [BrandWorkspace, 'guide'],
  BR08: [BrandWorkspace, 'match'], BR09: [BrandWorkspace, 'audience'], BR09D: [BrandWorkspace, 'audience-sources'], BR10: [BrandWorkspace, 'split'], BR11: [BrandWorkspace, 'review'],
  I02: [InvestorWorkspace, 'projects'], I09: [InvestorWorkspace, 'safeguards'],
  G08: [GovernmentWorkspace, 'projects'], G02: [GovernmentWorkspace, 'review'], G09: [GovernmentWorkspace, 'impact'],
  A08: [ArtistWorkspace, 'profile'], A02: [ArtistWorkspace, 'opportunities'],
  C10: [AudienceWorkspace, 'discover'], C12: [AudienceWorkspace, 'reservations'],
  I07: [DecisionPlatform, 'returns'], G06: [DecisionPlatform, 'assets'],
  A06: [DecisionPlatform, 'community'], C11: [DecisionPlatform, 'plan'], B24: [DecisionPlatform, 'review'],
}
const labels={expected_attendance:'预计人数（人）',avg_ticket_price:'平均票价（元）',artist_fee:'艺人费用（元）',venue_cost:'场馆费用（元）',marketing_cost:'宣发费用（元）',production_cost:'制作费用（元）'}
const statusLabels={completed:'已完成',active:'已启用',pending:'待核验',needs_review:'待核验',verified:'已核验',pending_input:'待补齐',failed:'加载失败，请重试',accepted:'已接收',submitted:'待验收'}
function stored(key,fallback) {try{return JSON.parse(localStorage.getItem(key)) || fallback}catch{return fallback}}

export function PenRouteFrame({children,role,path}) {
  const code=routePrototype(path,role)
  const page=manifest.web.find(p=>p.code===code)
  return <div className="pen-route" data-pen-node={page?.id} data-pen-code={page?.code}>
    {children}
  </div>
}

export function routePrototype(path,role) {
  const fixed={'/operations/projects':'B01','/operations/tasks':'B10','/operations/surveys':'B09','/operations/decision':'B13','/operations/review':'B24',
    '/partnership/opportunities':'BR02','/partnership/evidence':'BR05','/partnership/valuation':'BR06','/partnership/audience':'BR09',
    '/investment/projects':'I02','/investment/safeguards':'I09','/investment/returns':'I07',
    '/city/projects':'G08','/city/review':'G02','/city/impact':'G09','/city/assets':'G06',
    '/performer/profile':'A08','/performer/opportunities':'A02','/performer/community':'A06',
    '/audience/discover':'C10','/audience/reservations':'C12','/audience/plan':'C11','/users':'AD01','/admin/data':'AD02','/admin/project-grants':'AD03'}
  if(path.startsWith('/workbench/'))return path.split('/')[2]
  return fixed[path] || (path==='/' ? homes[role] : undefined)
}

export default function PenWorkspace({role,currentUser,initialCode}) {
  const params=useParams(), navigate=useNavigate(), code=params.code || initialCode || homes[role]
  const screen=manifest.web.find(p=>p.code===code)
  const assistantVariant=Boolean(screen && code !== 'BR09D' && /D$|F\d+$|V\d+$/.test(code))
  const board=assistantVariant ? manifest.web.find(p=>p.code===baseCode(code)) || screen : screen
  const boardCode=board?.code
  const layout=layouts[boardCode]
  const permitted=canVisit(screen,currentUser), kind=screen ? category(screen) : 'permission'
  const tenant=stored('starhub-tenant',{}), scope=draftKey(currentUser,tenant,'project'), draftScope=draftKey(currentUser,tenant)
  const [selectedProjectId,setProjectId]=useState(()=>Number(localStorage.getItem(scope) || 0))
  const [projects,setProjects]=useState([])
  const project=projects.find(p=>p.id===selectedProjectId)
  const projectId=project?.id || 0
  const [loaded,setLoaded]=useState(null), [loadError,setLoadError]=useState(null), [error,setError]=useState('')
  const [projectState,setProjectState]=useState('loading')
  const [projectError,setProjectError]=useState('')
  const [draft,setDraft]=useState(()=>stored(draftScope,{artist_name:'',city:'',description:'',type:'concert'})), [busy,setBusy]=useState(false), [message,setMessage]=useState(''), [calculation,setCalculation]=useState(null)
  const selectedDraftKey=kind==='finance'?draftKey(currentUser,tenant,'finance-'+projectId):draftScope
  const shownDraft=kind==='finance'?stored(selectedDraftKey,{}):draft
  const voiceEntry=boardCode==='B02' && new URLSearchParams(window.location.search).get('input')==='voice'
  const [assistantState,setAssistantState]=useState({code,open:assistantVariant||voiceEntry})
  const assistant=assistantState.code===code ? assistantState.open : assistantVariant||voiceEntry
  const setAssistant=open=>setAssistantState({code,open})
  const loadProjects=role!=='Admin' && (boardCode!==homes[role] || role==='Organizer' || assistant)
  const lock=useRef(false)
  const [refresh,setRefresh]=useState(0)
  const headers=()=>getAuthHeaders()
  const choose=id=>{localStorage.setItem(scope,String(id));setProjectId(Number(id));setCalculation(null);setMessage('');setError('')}
  const update=(key,value)=>{if(kind==='finance'){localStorage.setItem(selectedDraftKey,JSON.stringify({...shownDraft,[key]:value}));setDraft(old=>({...old}));return}setDraft(old=>{const next={...old,[key]:value};localStorage.setItem(draftScope,JSON.stringify(next));return next})}
  function applyHarness(target,patch){
    if(role!=='Organizer' || (target==='finance'&&!projectId))return false
    if(target==='finance'){const key=draftKey(currentUser,tenant,'finance-'+projectId);localStorage.setItem(key,JSON.stringify({...stored(key,{}),...patch}))}
    else setDraft(old=>{const base=voiceEntry && old._project_id?{type:'concert'}:old;const next=mergeIntentInput(base,patch);localStorage.setItem(draftScope,JSON.stringify(next));return next})
    setAssistant(false);navigate('/workbench/'+(target==='finance'?'B03':'B02'));return true
  }

  useEffect(()=>{
    if(!permitted) return
    const controller=new AbortController()
    if(!loadProjects) {setProjectState('success');return}
    setProjectState('loading');setProjectError('')
    API.get('/decision/workspace',{headers:headers(),signal:controller.signal}).then(response=>{if(!controller.signal.aborted){setProjects(response.data.data.projects || []);setProjectState('success')}})
      .catch(e=>{if(!controller.signal.aborted){setProjects([]);setProjectState('error');setProjectError(e.response?.status===403?'缺少项目访问权限，请联系管理员。':'加载失败，请重试')}})
    return()=>controller.abort()
  },[loadProjects,scope,permitted,refresh])
  const path=permitted && kind==='sources' && role!=='Admin' ? projectId && '/projects/'+projectId+'/data-context' : permitted && !boardBindings[boardCode] && !['sources','users'].includes(kind) && ![homes[role],'B01','B02','B03','B09','B27','B29','AD05'].includes(boardCode)
    ? ['B11','B12'].includes(boardCode) ? projectId && '/projects/'+projectId+'/data-context'+(boardCode==='B12'?'?include_draft_candidates=true':'') : queryFor(board,projectId)
    : null
  const loadKey=path ? JSON.stringify([path,scope,refresh]) : null
  const result=loadKey && loaded?.key===loadKey ? loaded.data : null
  const requestError=loadKey && loadError?.key===loadKey ? loadError.message : ''
  const loadState=!loadKey || loaded?.key===loadKey ? 'success' : requestError ? 'error' : 'loading'
  const items=['data','judgment'].includes(kind)?sourceRows(result):displayRows(result)
  useEffect(()=>{
    if(!path)return
    const controller=new AbortController()
    API.get(path,{headers:headers(),signal:controller.signal}).then(response=>{
      if(!controller.signal.aborted){setLoadError(null);setLoaded({key:loadKey,data:response.data.data})}
    }).catch(e=>{if(!controller.signal.aborted){setLoaded(null);setLoadError({key:loadKey,message:e.response?.status===403?'缺少项目或数据来源权限，请联系管理员。':'加载失败，请重试'})}})
    return()=>controller.abort()
  },[path,loadKey])
  async function run(action) {
    if(lock.current)return
    lock.current=true;setBusy(true);setMessage('');setError('')
    try{await action()}catch(e){setError(e.response?.data?.detail && typeof e.response.data.detail==='string'?e.response.data.detail:e.message || '加载失败，请重试')}
    finally{lock.current=false;setBusy(false)}
  }
  function saveIntent(payload, next) {
    run(async()=>{
      const body=payload(draft), signature=JSON.stringify(body), saved=stored(draftScope+':submitted',null)
      if(saved?.signature===signature && projects.some(p=>p.id===saved.id)){choose(saved.id);navigate('/workbench/'+next);return}
      const existing=draft._project_id && projects.find(p=>p.id===draft._project_id)
      if(draft._project_id && !existing)throw new Error('缺少草稿对应项目的访问权限，请重新选择项目。')
      const response=await API.post(existing?'/projects/'+existing.id+'/versions':'/projects',body,{headers:headers()})
      const project=existing?{...existing,...body}:response.data.data
      localStorage.setItem(draftScope+':submitted',JSON.stringify({signature,id:project.id}))
      setProjects(current=>current.some(p=>p.id===project.id)?current:[project,...current])
      choose(project.id);setRefresh(v=>v+1);navigate('/workbench/'+next)
    })
  }
  function calculate(event){event.preventDefault();run(async()=>{const response=await API.post('/finance/calculate',financePayload(shownDraft,projectId),{headers:headers()});setCalculation(response.data.data);setMessage('测算结果已返回，需负责人核验。')})}
  const recordRows=kind==='records' && result?.records ? displayRows(result.records) : items
  if(!screen || !permitted)return <section className="pen-glass pen-empty" role="alert"><h2>缺少当前页面权限</h2><p>请联系管理员分配对应角色和项目职责。</p><Link className="button button-secondary" to="/">返回工作区</Link></section>

  let body
  if(boardCode==='B00')body=<ProjectOverview projects={projects} projectId={projectId} onChoose={choose} loading={projectState==='loading'} error={projectState==='error'}/>
  else if(boardCode==='I01')body=<InvestorOverviewBoard/>
  else if(boardCode==='A08')body=<ArtistMaterialsBoard/>
  else if(boardCode==='AD04')body=<section className="pen-glass"><h3>选择维护事项</h3><p>账号用于分配业务角色；项目授权用于配置指定账号在单个项目中的职责；数据接入用于核对连接器和资料来源。</p><p>请选择上方对应的管理入口。</p></section>
  else if(boardCode==='AD05')body=<SourceReviewBoard/>
  else if(boardCode===homes[role] && overview[role]) {const Component=overview[role];body=<Component />}
  else if(['B01','B02'].includes(boardCode))body=<ProjectOperations projects={projects} onChoose={choose} loading={projectState==='loading'} error={projectState==='error'} showSummary={boardCode==='B01'} onRetry={()=>setRefresh(v=>v+1)}/>
  else if(boardCode==='B03')body=<TicketScenarios key={projectId} projectId={projectId} draft={shownDraft} projectSelector={projectSelector()} onSaved={()=>setRefresh(v=>v+1)}/>
  else if(boardCode==='B11')body=<ProjectGuide projects={projects} projectId={projectId} onChoose={choose} sources={result?.sources}
    loading={loadState==='loading'} error={requestError} guideKey={draftKey(currentUser,tenant,'guide')}/>
  else if(boardCode==='B12')body=<ProjectSourceReview key={projectId+':'+(result?.fingerprint || '')} project={project} projectSelector={projectSelector()} result={result} loading={loadState==='loading'} error={requestError} onRead={()=>setAssistant(true)} onAdopt={rows=>{
    if(!project || result?.project_id!==project.id)return
    const next={...project,_project_id:project.id,...Object.fromEntries(rows.map(r=>[r.field,r.value])),_adopted_sources:rows}
    setDraft(next);localStorage.setItem(draftScope,JSON.stringify(next))
  }}/>
  else if(boardCode==='B27')body=<ProjectConditions project={project} projectSelector={projectSelector()}/>
  else if(boardCode==='B29')body=<ProjectGaps project={project} projectSelector={projectSelector()} currentUser={currentUser}/>
  else if(boardBindings[boardCode]) {const [Component,mode]=boardBindings[boardCode];body=<Component key={boardCode} role={role} currentUser={currentUser} mode={mode}/>}
  else if(kind==='users')body=<UserManagement currentUser={currentUser} creationOnly compact />
  else if(kind==='sources')body=role==='Admin'?<DataConnectorRegistry />:<section className="pen-glass"><h3>当前项目授权来源</h3>{projectSelector()}{projectId?<ProjectSourceReview key={projectId} project={project} result={result} loading={loadState==='loading'} error={requestError} onRead={()=>setAssistant(true)}/>:<p>请先选择有权限的项目。</p>}</section>
  else if(boardCode==='B09')body=<SurveyManagement />
  else if(kind==='reports')body=projectId?<ReportSuite key={projectId} projectId={projectId}/>:null
  else if(kind==='intent')body=<QuickIntent draft={draft} update={update} save={saveIntent} busy={busy}/>
  else if(kind==='judgment')body=<div className="pen-panel-grid"><section className="pen-glass"><h3>现在能判断什么？</h3><p>先核验报价、成本和需求依据。资料不足时保留意向，继续比较其他方案。</p><p className="pen-muted">未确认版权与批文时，限制开票和执行；仍可查看资料和补件。</p><Link to="/workbench/B13" className="button button-primary">决定下一步</Link></section><section className="pen-glass"><h3>依据与缺项</h3><p>公开资料需要保留来源与日期。</p><Link className="button button-secondary" to="/workbench/B29">补充关键资料</Link></section>{projectId>0 && <ReportSuite projectId={projectId}/>}</div>
  else if(kind==='next')body=<div className="pen-panel-grid">{[['B29','补充关键资料','我来填，或邀请有权限的成员协作。'],['B17','比较其他方案','查看艺人、城市或场馆的可选资料。'],['B02','先保留意向','稍后再看；已有输入保留。']].map(([target,title,copy])=><section key={target} className="pen-glass"><h3>{title}</h3><p>{copy}</p><Link className="button button-secondary" to={'/workbench/'+target}>继续</Link></section>)}</div>
  else if(kind==='finance' && screen.role==='B')body=<section className="pen-glass"><h3>真实参数测算</h3><form onSubmit={calculate}><div className="pen-form-grid">{Object.entries(labels).map(([key,label])=><label key={key}>{label}<input type="number" min="0" step="1" value={shownDraft[key] ?? ''} onChange={e=>update(key,e.target.value)} placeholder="待补齐"/></label>)}</div><div className="pen-actionbar"><button className="button button-primary" disabled={busy || !projectId}>计算盈亏</button></div></form>{message && <><p>{message}</p><dl className="pen-result">{displayRows([{name:'当前结果',...calculation}])[0]?.fields.map(f=><div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl></>}</section>
  else if(kind==='tasks')body=role==='Organizer'?<BusinessWorkspace mode="tasks" />:<CollaborationWorkspace role={role} currentUser={currentUser}/>
  else if(['risks','records'].includes(kind) && code!=='B40')body=<DecisionPlatform role={role} mode={role==='Organizer'?/复盘|实绩/.test(screen.title)?'review':'decision':role==='Investor'?'returns':role==='Brand'?'valuation':role==='Government'?'assets':role==='Artist'?'community':'plan'} />
  else body=<section className="pen-glass"><div className="panel-heading"><h3>{screen.panels.find(p=>!/[成功已]|暂无|八步/.test(p.title))?.title || '当前记录'}</h3><span className="pen-muted">当前账号的授权范围</span></div>
    {loadState==='loading'?<p role="status" className="pen-empty">正在加载…</p>:!recordRows.length?<p className="pen-empty">暂无记录</p>:<div className="pen-records">{recordRows.map(row=><article key={row.id}><div className="pen-record-head"><strong>{row.title}</strong><span>{statusLabels[row.status] || row.status}</span></div><dl className="pen-result">{row.fields.map(field=><div key={field.label}><dt>{field.label}</dt><dd>{field.label==='状态'?statusLabels[field.value] || field.value:field.value}</dd></div>)}</dl></article>)}</div>}
    {kind==='ticketing' && <p className="pen-muted">实际销量、退款、核销与结算须项目级授权数据和回执。公开搜索资料不能代替实绩。</p>}
  </section>

  function projectSelector(){
    return <label>当前项目<select value={projectId || ''} onChange={e=>choose(e.target.value)}><option value="">请选择项目</option>
      {projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
  }
  const assistantTrigger=<AssistantTab open={assistant} onOpen={()=>setAssistant(true)}/>
  const displayError=error || requestError || projectError
  const closeIntake=()=>{setError('');navigate('/operations/projects')}
  return <div className={'pen-scene'+(layout?' pen-board-layout pen-board-'+boardCode.toLowerCase():'')} data-pen-node={screen.id} data-pen-code={code}>
    <div className="pen-scene-heading"><div>{!layout && <span className="eyebrow">{roleMeta[role].label} / {board.title}</span>}
      <h2>{layout?.[0] || board.title}</h2><p>{layout?.[1] || (boardCode==='B03' ? '选择项目，核对票档参数并比较三种测算情景。':'围绕当前项目核验资料，完成下一步。')}</p></div>
      {boardCode==='B01' && <><Link className="button button-secondary" to="/workbench/B41">管理公开招募</Link><Link className="button button-primary" to="/workbench/B02">＋ 新建项目</Link></>}
    </div>
    {['B00','B01'].includes(boardCode) && <ProjectActivity projects={projects} onChoose={choose}
      loading={projectState==='loading'} error={projectState==='error'} onRetry={()=>setRefresh(v=>v+1)}/>}
    {!layout && role !== 'Brand' && role !== 'Admin' && <div className="pen-contextbar">{projectSelector()}<span className="pen-muted">{tenant.name || '当前客户空间'}</span>
      <button className="button button-secondary" onClick={()=>setRefresh(v=>v+1)}>刷新</button></div>}
    {displayError && boardCode!=='B02' && <div className="pen-glass pen-error" role="alert">{displayError} <button className="button button-secondary" onClick={()=>{setError('');setRefresh(v=>v+1)}}>重试</button></div>}
    {!projectId && !layout && role !== 'Brand' && role !== 'Admin' && !['home','overview','intent','next','users','sources'].includes(kind) && <p className="pen-context-note">请先选择有权限的项目。</p>}
    {role==='Organizer' && ['B04','B32','B36','B24'].includes(boardCode) && <ProjectSteps />}
    {body}
    {boardCode==='B02' ? <ProjectIntake draft={draft} update={update} save={saveIntent} busy={busy}
      error={error} onClose={closeIntake} assistantTrigger={assistantTrigger} projectId={projectId} onVoice={()=>setAssistant(true)}/> : createPortal(assistantTrigger,document.body)}
    {assistant && <AssistantDrawer onClose={()=>setAssistant(false)}>
      {role==='Organizer' && boardCode==='B02'?<HarnessChat key="intake" intake onApply={applyHarness}/>:projectId>0?<HarnessChat key={projectId} projectId={projectId} onApply={role==='Organizer'?applyHarness:undefined}/>:
        <div className="pen-assistant-empty">
          {role==='Admin'?<HarnessChat />:
            projectState==='loading'?<p role="status">正在加载已授权项目…</p>:
            projectState==='error'?<p role="alert">{projectError} <button type="button" className="button button-secondary" onClick={()=>setRefresh(v=>v+1)}>重试</button></p>:
            <>{projects.length>0&&projectSelector()}<HarnessChat /></>}
        </div>}
    </AssistantDrawer>}
  </div>
}
