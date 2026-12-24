import {roleFlow} from '../../../ip_actor_uniapp_x/services/roleFlow'
const {labels:flowLabels,targets:roleTargets,stage:roleStage}=roleFlow('Brand','web')
import {useState} from 'react'
import {Link,useSearchParams} from 'react-router-dom'
import layout from '../../../ip_actor_uniapp_x/pen/brandLayout.json'
import {getBrandWorkspace} from '../api'
import {useWorkspace,WorkspaceState} from '../pages/workspaceSupport'
import {useCollaboration,statusText} from '../pages/collaborationSupport'
import {ItemRow,CreateItem} from '../pages/CollaborationWorkspace'
import {useDecision} from '../pages/DecisionPlatform'
import OperatingRecords from '../components/OperatingRecords'
import {BrandInterestHistory,BrandProjectData} from '../pages/BrandWorkspace'
import BrandAudience from '../pages/BrandAudience'
import {brandRightsFilters, brandShortcuts, filterBrandRights} from '../../../ip_actor_uniapp_x/services/brandJourney'
import {brandMatchDraftKey} from '../../../ip_actor_uniapp_x/services/brand'

import './brandBoard.css'

const aliases={'/':'BR01','/collaboration':'BR03','/partnership/opportunities':'BR02','/partnership/evidence':'BR05','/partnership/valuation':'BR06','/partnership/audience':'BR09'}
export function brandRoute(path){const clean=path.replace(/\/+$/,'')||'/';const code=/^\/workbench\/(BR\d+D?)$/.exec(clean)?.[1];return Object.hasOwn(aliases,clean)?aliases[clean]:code&&Object.hasOwn(layout.web,code)?code:null}
const to=(c,id)=>'/workbench/'+c+(id?'?project='+id:'')
const steps=roleTargets
const next={BR01:'BR02',BR02:'BR03',BR03:'BR04',BR04:'BR05',BR05:'BR11',BR06:'BR10',BR07:'BR02',BR08:'BR09',BR09:'BR10',BR09D:'BR10',BR10:'BR11',BR11:'BR05'}
const fmt=n=>Number.isFinite(n)?(n*100).toFixed(1)+'%':'待评估'
const table=(headers,rows)=><div className="bp-scroll"><table><thead><tr>{headers.map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map(([a,b,c],i)=><tr key={i}><th scope="row">{a}</th><td>{b}</td><td>{c}</td></tr>)}</tbody></table></div>
export default function BrandBoard({code,currentUser,tenant}){
 const [params,setParams]=useSearchParams(),workspace=useWorkspace(getBrandWorkspace), collab=useCollaboration(),dec=useDecision()
 const [goal,setGoal]=useState('曝光'),[filter,filterBy]=useState('all'),[selectedItem,selectItem]=useState(0)
 const board=layout.web[code],projects=workspace.data?.projects||[]
 const candidateCount=new Set([...projects,...(workspace.data?.discovery||[])].map(x=>x.id)).size
 const scoped=params.has('project'),p=scoped?projects.find(p=>p.id===Number(params.get('project'))):projects[0]
 const missingProject=scoped&&!p
 const rights=missingProject?[]:(collab.data?.items||[]).filter(i=>i.kind==='rights' && (!p||i.project_id===p.id))
 const items=missingProject?[]:(collab.data?.items||[]).filter(i=>i.kind==='brand_demand'&&(!p||i.project_id===p.id))
 const records=(dec.data?.records||[]).filter(r=>r.kind==='sponsorship'&&r.project_id===p?.id)
 const record=records[0],verified=record?.status==='verified',sales=verified?record.result?.sales_roi:null
 const filtered=filterBrandRights(rights,filter)
 const chosen=filtered.find(r=>r.id===selectedItem)||filtered[0]
 const link=(dest,label)=> <Link className="bp-link" to={to(dest,p?.id)}>{label||layout.web[dest].title}</Link>
 const chooseProject=id=>{const query=new URLSearchParams(params);if(id)query.set('project',id);else query.delete('project');setParams(query);selectItem(0)}
 const picker=projects.length>0&&<label className="bp-project">当前合作项目 <select value={p?.id||''} onChange={e=>chooseProject(e.target.value)}>{missingProject&&<option value="" disabled>请重新选择项目</option>}{projects.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
 const note=<p className="bp-note">暂无记录</p>
 const work=(kind)=>!p?note:dec.data?<OperatingRecords key={kind+':'+p.id} role="Brand" onlyKind={kind} data={{...dec.data,records:dec.data.records||[]}} selectedProject={p.id} mutate={dec.mutate} busy={dec.busy} onError={dec.setError}/>:null
 const list=(rows)=>rows.length&&collab.data?rows.map(r=><ItemRow key={r.id} item={r} data={collab.data} controller={collab}/>):note
 const rows=[['目标受众',p?.city||'城市与画像来源待补','待核验'],...['联合视觉露出','现场体验区'].map((label,i)=>{const right=(p?.rights||[]).find(r=>r.rights_type===(i?'现场':'内容'));return [label,right?.title||'暂无记录',statusText[right?.status]||'待确认']}),['实际销售 ROI',fmt(sales),sales==null?'暂无销售凭证':'已核验']]
 const step=roleStage(code,params.get('step'))
 function body(name){
  if(name==='品牌方常用操作')return <nav className="bp-shortcuts" aria-label="品牌方常用操作">{brandShortcuts.map(([dest,label,desc])=><Link key={dest} to={to(dest)}><strong>{label}</strong><small>{desc}</small></Link>)}</nav>
  if(name==='八步项目导航')return <nav className="bp-steps" aria-label="项目阶段">{flowLabels.map(([a,b],i)=><Link key={a} aria-current={step===i+1?'step':undefined} to={to(steps[i],p?.id)+(p?'&':'?')+'step='+(i+1)}><b>{i+1} {a}</b><small>{b}</small></Link>)}</nav>
  if(['合作候选','权益待确认','实际销售'].includes(name))return <><small>{name}</small><strong className="bp-metric">{name==='合作候选'?candidateCount:name==='权益待确认'?rights.filter(i=>['shared','replied'].includes(i.status)).length:'暂无记录'}</strong><small>{name==='实际销售'?'不从曝光价值换算销量':name==='合作候选'?'候选不代表签约':'数量、时点与载体'}</small></>
  if(name==='角色限定数据')return <><header><h3>{p?.name||'合作权益'}</h3></header><p>按当前身份读取；未核验项不显示为完成。</p>{table(['权益或依据','约定口径','当前状态'],rows)}</>
  if(name==='来源与动作')return <><h3>来源与版本</h3><p>请核对项目资料、来源和权益交付约定。</p>{p&&link('BR03','填写当前项目需求')}{code==='BR02'&&<BrandProjectData mode="filters"/>}</>
  if(name==='提交表单')return <>{p&&collab.data?<CreateItem key={p.id} role="Brand" currentUser={currentUser} initialProject={p.id} lockProject itemKind="brand_demand" data={collab.data} controller={collab}/>:note}{list(items.filter(i=>i.status==='draft'))}</>
  if(name==='提交边界')return <><h3>确认提交范围</h3><p>草稿仅自己可见。发送给主办方后，可在回执中查看处理状态。</p>{link('BR04','查看发送回执')}</>
  if(name==='处理回执')return <><h3>处理回执</h3><BrandInterestHistory interests={workspace.data?.interests} projectId={params.get('project')}/>{list(items.filter(i=>i.status!=='draft'))}{link('BR01','返回工作台')}</>
  if(name==='协作事项列表')return <><h3>与我相关的协作</h3><div className="bp-actions" role="group" aria-label="协作状态">{brandRightsFilters.map(([value,label])=><button type="button" className="bp-choice" aria-pressed={filter===value} key={value} onClick={()=>filterBy(value)}>{label}</button>)}</div>{filtered.map(i=><button key={i.id} className="bp-choice bp-item" aria-pressed={i.id===chosen?.id} onClick={()=>selectItem(i.id)}>{i.title} · {statusText[i.status]||'待核对'}</button>)}{!filtered.length&&note}</>
  if(name==='权益证据详情')return <><h3>交付记录</h3>{list(chosen?[chosen]:[])}</>
  if(name==='参数与材料')return <><h3>{name}</h3>{work('sponsorship')}</>
  if(name==='指标与核验状态')return <><h3>展示口径</h3>{table(['指标','结果','核验状态'],[['权益估值',record?.result?.total_value??'待补齐来源','按来源核验'],['估值 ROI',fmt(record?.result?.roi),'非实际销售'],['实际销售 ROI',fmt(sales),verified?'已核验':'待核验']])}</>
  if(name==='三步操作指引')return <details open><summary>品牌合作三步指引</summary><ol className="bp-guide"><li>查找并收藏已开放的候选项目</li><li>提交合作意向，等待审核</li><li>获准后填写正式需求、核对交付与验收</li></ol></details>
  if(name==='快速选择')return <><h3>本次想处理什么？</h3><div className="bp-actions" role="group" aria-label="合作目标">{['曝光','互动','转化'].map(x=><button type="button" className="bp-choice" key={x} aria-pressed={goal===x} onClick={()=>setGoal(x)}>{x}</button>)}</div></>
  if(name==='根据选择获取的资料')return <><h3>结果与来源</h3>{table(['评估事项','资料','来源状态'],[['合作候选',candidateCount+' 个','开放或已授权项目'],['权益清单',rights.length+' 项','协作记录'],['效果指标',goal==='转化'?fmt(sales):'待核验','需独立凭证']])}{link('BR02','查看合作候选')}</>
  if(name==='票务核心页入口')return '品牌合作评估 · 仅显示有权查看的资料'
  if(name==='当前步骤所需资料'){
   if(code.startsWith('BR09'))return <BrandAudience embedded key={code} initialSources={code==='BR09D'}/>
   if(code==='BR08')return <><h3>品牌目标、目标客群与合作条件</h3><BrandProjectData mode="filters" matchDraftKey={brandMatchDraftKey(currentUser?.id,tenant?.id)}/></>
   return <><h3>{code==='BR10'?'现金与实物、交付范围与估值来源':'投入、验收范围、销售线索与归因区间'}</h3>{work('sponsorship')}</>
  }
  if(name==='数据结果与处理动作')return <><h3>结果、证据与下一步处理</h3>{code==='BR08'?work('brand_match'):code==='BR11'?list(rights):table(['处理项','当前数据／状态','依据与动作'],code==='BR10'?[['估值比较',record?.result?.total_value??'待补齐','核对报价及计价依据'],['交付清单',rights.length+' 项','核验位置、数量与日期'],['确认结果',record?.payload?.settlement_recommendation||'暂无记录','实物不能计入现金回款']]:[['画像结果','匿名城市观演意向','年龄、消费和兴趣暂缺授权'],['代表性','登记观众','不代表全部购票观众'],['可用字段','按月去重登记人数','不提供个人身份资料']])}</>
  if(name==='阻塞条件与下一步')return <><h3>资料待核验</h3><p>曝光、意向和估值不能替代实际销售凭证。</p>{link(next[code],'查看关联页面')}</>
 }
 const frames=[...board.frames].sort((a,b)=>a.y-b.y||a.x-b.x)
 const groups=[...new Set(frames.map(f=>f.y))]
 return <article className="bp-board" data-pen-code={code} data-pen-node={board.id}><header><h2>{code==='BR01'?'品牌合作工作台':code.startsWith('BR09')?'受众洞察':board.title}</h2><p>按当前账号查看合作资料，实际销售需独立证据。</p></header>
 {workspace.status!=='success'?<WorkspaceState {...workspace}/>:<>
 {!['BR01','BR07','BR09','BR09D'].includes(code)&&(code!=='BR03'||missingProject)&&picker}
 {missingProject&&!(code==='BR04'&&workspace.data?.interests?.some(row=>row.project_id===Number(params.get('project'))))&&<p role="status">当前项目不在你的授权范围内，请重新选择。 {link('BR02','返回合作候选')}</p>}
 {[collab,dec].map((c,i)=>c.error?<p role="alert" key={i}>{c.error} <button onClick={()=>c.reload()}>重试</button></p>:null)}
 {groups.map((y,i)=>{const row=frames.filter(f=>f.y===y);const width=row.at(-1).x+row.at(-1).w-row[0].x;return <div className="bp-row" key={y} style={{width:(100*width/1104)+'%',columnGap:row.length>1?(100*(row[1].x-row[0].x-row[0].w)/width)+'%':0,gridTemplateColumns:row.map(f=>f.w+'fr').join(' '),marginTop:i?y-groups[i-1]-Math.max(...frames.filter(f=>f.y===groups[i-1]).map(f=>f.h)):y-152}}>{row.map(f=><section key={f.id} data-panel={f.name} data-node={f.id} style={{minHeight:f.h}}>{body(f.name)}</section>)}</div>})}
 <footer>{link(next[code],'下一步：'+layout.web[next[code]].title)} {link('BR07','合作指引')} {link('BR08','受众匹配')} {link('BR09D','样本来源')} {code==='BR05'&&link('BR02','查看受众与合作权益')}</footer></>}</article>
}
