import {roleFlow} from '../../../ip_actor_uniapp_x/services/roleFlow'
const {labels:flowLabels,targets:roleTargets,stage:roleStage}=roleFlow('Government','web')
import {useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Link,useNavigate,useSearchParams} from 'react-router-dom'
import API,{getGovernmentWorkspace} from '../api'
import {getAuthHeaders,apiErrorMessage} from '../httpClient'
import {useWorkspace,WorkspaceState} from '../pages/workspaceSupport'
import {useCollaboration,statusText} from '../pages/collaborationSupport'
import {ItemRow} from '../pages/CollaborationWorkspace'
import {useDecision} from '../pages/DecisionPlatform'
import OperatingRecords from '../components/OperatingRecords'
import {AssistantDrawer,AssistantTab} from '../components/DataAssistant'
import HarnessChat from '../components/HarnessChat'
import layout from '../../../ip_actor_uniapp_x/pen/governmentLayout.json'
import {goals,next,governmentModel,sendSupplement} from '../../../ip_actor_uniapp_x/services/government'
import './governmentBoard.css'

const aliases={'/':'G01','/city/projects':'G08','/city/review':'G02','/city/assets':'G06','/city/impact':'G09','/collaboration':'G03'}
export function governmentRoute(path){const clean=path.replace(/\/+$/,'')||'/';const code=/^\/workbench\/(G\d+D?)$/.exec(clean)?.[1];return Object.hasOwn(aliases,clean)?aliases[clean]:Object.hasOwn(layout.web,code)?code:null}
const note='平台记录不代替法定审批；不展示内部净利与艺人报价。'
const descriptions={G03:'表单内容保留为草稿；失败可重试。',G04:'提交成功后可查询回执与处理状态。',G06:'资产投入、消费带动与补贴杠杆分别记录；系数须有来源。',G07:'选择城市与项目，再核对材料来源。',G08:'政府／文旅 · 场馆与城市承接条件',G09:'政府／文旅 · 消费与补贴实绩分列核验'}
function table(head,rows){return <div className="bp-scroll"><table><thead><tr>{head.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(([a,b,c])=><tr key={a}><th scope="row">{a}</th><td>{b}</td><td>{c}</td></tr>)}</tbody></table></div>}
function Supplement({p,collab,scope,done}){
 const [f,set]=useState(()=>{try{return JSON.parse(localStorage.getItem(scope))||{}}catch{return {}}}),[error,fail]=useState(''),[busy,wait]=useState(false),lock=useRef(false)
 function save(v){set(v);localStorage.setItem(scope,JSON.stringify(v))}
 async function submit(e){e.preventDefault();if(lock.current)return;lock.current=true;wait(true);fail('')
 const key=f.key||crypto.randomUUID();save({...f,key})
 try{await sendSupplement(async(path,body)=>(await API.post(path,body,{headers:getAuthHeaders()})).data.data,p,f,key);localStorage.removeItem(scope);done()}
 catch(e){fail(e.response?apiErrorMessage(e,'发送失败，请重试'):e.message)}finally{lock.current=false;wait(false)}}
 const edit=k=>e=>save({...f,[k]:e.target.value,key:null})
 return <form onSubmit={submit} className="gov-form"><label>待补材料 *<textarea required value={f.materials||''} onChange={edit('materials')}/></label><label>截止日期<input required type="date" value={f.due_date||''} onChange={edit('due_date')}/></label><label>接收角色 · 主办方<select required value={f.recipient||''} onChange={edit('recipient')}><option value="">请选择项目处理人</option>{(collab.members||[]).filter(x=>['Organizer','B'].includes(x.group_code)).map(x=><option value={x.id} key={x.id}>{x.name}</option>)}</select></label><label>说明<textarea value={f.note||''} onChange={edit('note')}/></label>{error&&<p role="alert">{error}</p>}<button className="button button-primary" disabled={busy}>{busy?'正在发送…':'发送补件要求'}</button></form>
}
export default function GovernmentBoard({code,currentUser,tenant}){
 const w=useWorkspace(getGovernmentWorkspace),c=useCollaboration(),d=useDecision(),[params,setParams]=useSearchParams(),nav=useNavigate()
 const [selected,setGoals]=useState(['安全材料']),[open,setOpen]=useState(code==='G09D'),[notice,say]=useState('')
 const b=layout.web[code],base=code==='G09D'?'G09':code,m=governmentModel(w.data||{},c.data||{},d.data||{},params.get('project')),p=m.p
 const scope='gov:'+currentUser.id+':'+(tenant?.id||0)+':'+(p?.id||0)+':'+base
 const url=(dest,step)=>'/workbench/'+dest+'?'+new URLSearchParams({...p&&{project:p.id},...step&&{step}})
 const link=(dest,label)=> <Link className="bp-link" to={url(dest)}>{label||layout.web[dest].title}</Link>
 const step=roleStage(base,params.get('step'))
 const record=(kind)=>p&&d.data?<OperatingRecords role="Government" key={kind+p.id} onlyKind={kind} data={{...d.data,records:d.data.records||[]}} selectedProject={p.id} mutate={d.mutate} busy={d.busy} onError={d.setError}/>:<p>暂无记录</p>
 const picker=m.projects.length>1&&<label>当前项目 <select value={p?.id||''} onChange={e=>setParams({project:e.target.value})}>{m.projects.map(x=><option key={x.id} value={x.id}>{x.city?x.city+' · ':''}{x.name}</option>)}</select></label>
 const items=m.supplements.filter(i=>i.status!=='draft'&&i.owner_id===currentUser.id)
 function panel(name){
 if(name==='八步项目导航')return <nav className="bp-steps" aria-label={name}>{flowLabels.map(([a,b],i)=><Link key={a} aria-current={step===i+1?'step':undefined} to={url(roleTargets[i],i+1)}><b>{i+1} {a}</b><small>{b}</small></Link>)}</nav>
 if(['城市项目','待补材料','实际消费'].includes(name))return <><small>{name}</small><strong className="bp-metric">{{城市项目:m.projects.length,待补材料:m.pending,实际消费:m.spend}[name]}</strong><small>{{城市项目:'已授权项目',待补材料:'当前项目报批与安全',实际消费:'不使用预计到场推算'}[name]}</small></>
 if(name==='角色限定数据')return <><h3>{p?.name||'项目材料'}</h3><p>按当前身份读取；未核验项不显示为完成</p>{table(['材料','登记信息','核验状态'],m.rows)}</>
 if(name==='来源与动作')return <><h3>来源与版本</h3><p>正式文号、场馆资料与成效凭证须逐项核对。</p><p>{note}</p>{link('G03','提出补件')}</>
 if(name==='提交表单')return <>{p&&c.data?<Supplement key={scope} p={p} collab={c.data} scope={scope} done={()=>nav(url('G04'))}/>:<p>暂无记录</p>}{link('G02','返回详情')}</>
 if(name==='提交边界')return <><h3>确认提交范围</h3><p>对象：政府／文旅</p><p>接收人：当前项目主办方</p><p>提交仅生成补件事项，不改变法定审批状态。</p>{link('G04','查看已发送事项')}</>
 if(name==='处理回执')return <><h3>{items.length?'补件要求已发送':'处理回执'}</h3>{items.length?items.map(i=><ItemRow key={i.id} item={i} data={c.data} controller={c}/>):<p>暂无记录</p>}<p>事项仍由有权的下一处理人继续处理。</p>{link('G03','查看材料核验协作')} {link('G01','返回工作台')}</>
 if(name==='参数与材料')return <><h3>资产与城市</h3>{record('asset')}<details><summary>适配规则版本与依据</summary>{record('city_fit')}</details></>
 if(name==='指标与核验状态')return <><h3>展示口径</h3>{table(['指标','登记信息','核验说明'],[['容量与档期',m.venue?.capacity??'暂无记录','需场馆确认'],['消费带动',m.spend,'实际客流与系数分别核验'],['补贴杠杆',m.impact?.payload?.subsidy??'暂无记录','批复与到账分开核对']])}</>
 if(name==='三步操作指引')return <details open><summary>三步操作指引</summary><ol className="bp-guide"><li>选择城市与项目</li><li>勾选材料或成效需求</li><li>核对来源后补件或登记结果</li></ol></details>
 if(name==='快速选择')return <><h3>本次想处理什么？</h3>{Object.keys(goals).map(k=><label key={k}><input type="checkbox" checked={selected.includes(k)} onChange={()=>setGoals(selected.includes(k)?selected.filter(x=>x!==k):[...selected,k])}/>{k}</label>)}</>
 if(name==='根据选择获取的资料')return <><h3>结果与来源</h3>{selected.map(k=><p key={k}>{k} · {k==='安全材料'?m.rows[0][1]:k==='资产盘活'?m.asset?.title||'暂无记录':m.spend} {link(goals[k],'查看资料')}</p>)}{!selected.length&&'请选择所需资料'}</>
 if(name==='票务核心页入口')return '政府／文旅专属视图 · 按项目授权查看'
 if(name==='当前步骤所需资料')return <><h3>所需资料 · 点选优先，缺项可存草稿</h3><dl className="gov-inputs">{(base==='G08'?m.siteInputs:m.impactInputs).map(([a,b])=><div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></>
 if(name==='数据结果与处理动作')return <><h3>结果、证据与下一步处理</h3>{table(['处理项','当前数据／状态','依据与动作'],base==='G08'?m.siteResults:m.impactResults)}<details><summary>{base==='G08'?'登记承接条件与适配依据':'登记文旅成效与凭证'}</summary>{record(base==='G08'?'city_fit':'impact')}</details></>
 if(name==='阻塞条件与下一步')return <><h3>资料待核验</h3><p>{base==='G08'?'匹配不等于政府审批通过。':'缺真实消费来源与政策口径，结果待评估。'}</p>{link('G02','核对材料')} {link('G03','提出补件')}</>
 }
 const frames=b.frames,ys=[...new Set(frames.map(f=>f.y))],loaded=w.status==='success'&&c.data&&d.data
 return <article className="bp-board gov-board" data-pen-code={code} data-pen-node={b.id}><header><h2>{base==='G01'?'城市文旅工作台':base==='G04'&&!items.length?'补件处理回执':layout.web[base].title}</h2><p>{descriptions[base]||note}</p>{picker}</header>
 {w.status!=='success'&&<WorkspaceState {...w}/>}
 {[c,d].map((x,i)=>x.error?<p key={i} role="alert">{x.error} <button onClick={()=>x.reload()}>重试</button></p>:null)}
 {!loaded&&w.status==='success'&&!c.error&&!d.error&&<p role="status">正在加载项目资料…</p>}
 {loaded&&ys.map((y,i)=>{const prev=frames.filter(f=>f.y===ys[i-1]),row=frames.filter(f=>f.y===y);return <div className="bp-row" key={y} style={{width:((row.at(-1).x+row.at(-1).w-232)/1104*100)+'%',gridTemplateColumns:row.map(f=>f.w+'fr').join(' '),columnGap:row.length>1?row[1].x-row[0].x-row[0].w:0,marginTop:i?y-ys[i-1]-Math.max(...prev.map(f=>f.h)):0}}>{row.map(f=><section key={f.id} data-node={f.id} data-panel={f.name} style={{height:f.h}}>{panel(f.name)}</section>)}</div>})}
 {loaded&&<footer>{['G08','G09'].includes(base)&&p&&<DraftNote key={scope} scope={scope} notify={say}/>} {link(next[base],'下一步：'+layout.web[next[base]].title)} {link('G07','城市项目指引')}{notice&&<span role="status">{notice}</span>}</footer>}
 {createPortal(<AssistantTab open={open} onOpen={()=>base==='G09'?nav(url('G09D')):setOpen(true)}/>,document.body)}
 {open&&<AssistantDrawer onClose={()=>code==='G09D'?nav(url('G09'),{replace:true}):setOpen(false)}><h3>查文旅消费与补贴实绩</h3>{p?<HarnessChat key={p.id} projectId={p.id}/>:<HarnessChat />}</AssistantDrawer>}</article>
}
function DraftNote({scope,notify}){const [v,set]=useState(()=>localStorage.getItem(scope)||'');return <details><summary>保存草稿</summary><label>待核验说明<textarea value={v} onChange={e=>set(e.target.value)}/></label><button onClick={()=>{localStorage.setItem(scope,v);notify('草稿已保存在当前设备。')}}>保存草稿</button></details>}
