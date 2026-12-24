import {roleFlow} from '../../../ip_actor_uniapp_x/services/roleFlow'
const {labels:flowLabels,targets:roleTargets,stage:roleStage}=roleFlow('Investor','web')
import {useEffect,useRef,useState} from 'react'
import {Link,useNavigate,useParams,useSearchParams} from 'react-router-dom'
import {createPortal} from 'react-dom'
import {getDecisionWorkspace,decisionMutation} from '../decisionApi'
import {getCollaboration,collaborationMutation} from '../collaborationApi'
import {apiErrorMessage} from '../httpClient'
import {AssistantDrawer,AssistantTab} from '../components/DataAssistant'
import HarnessChat from '../components/HarnessChat'
import {statusText} from '../pages/collaborationSupport'
import boards from './investorBoards.json'
import {resolveFlowStep,withFlowStep} from '../../../ip_actor_uniapp_x/services/projectFlow'
import './investorBoard.css'

const urls={I01:'/',I02:'/investment/projects',I03:'/collaboration',I07:'/investment/returns',I09:'/investment/safeguards'}
const targets=roleTargets

const nextBoard={I07:'I07a',I07a:'I07',I09:'I10',I09D:'I10',I10:'I11',I11:'I03'}
const url=(code,id)=> (urls[code] || '/workbench/'+code)+(id?'?project='+id:'')
const stepDestination=code=>({I09D:'I09',I07a:'I07'})[code] || code
export function InvestorSteps({code,projectId}) {
  const [params]=useSearchParams()
  const carriedProject=Number(params.get('project'))
  const id=projectId ?? (Number.isSafeInteger(carriedProject) && carriedProject>0 ? carriedProject : undefined)
  const selected=roleStage(stepDestination(code),params.get('step'))
  const labels=flowLabels.flatMap(([a,b],i)=>[(i+1)+' '+a,b])
  return <nav className="iv-steps" aria-label="投资评估流程">
    <div>{targets.map((target,i)=>{
      const step=i+1, active=step===selected
      const path=target==='/artist' ? target+(id?'?project='+id:'') : url(target,id)
      return <Link key={step} className={active?'current':undefined} aria-current={active?'step':undefined}
        to={withFlowStep(path,step)}><strong>{labels[2*i]}</strong><small>{labels[2*i+1]}</small></Link>
    })}</div>
    {selected && <small>当前：{labels[2*(selected-1)].replace(/^\d+\s+/,'')} · {labels[2*(selected-1)+1]}</small>}
  </nav>
}
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
const rate=n=>Number.isFinite(n)?(n*100).toFixed(2)+'%':'待补齐'
const money=n=>Number.isFinite(n)?n.toLocaleString('zh-CN')+' 元':'待补齐'
function GridTable({headers,rows}){return <div className="iv-scroll"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(([k,v,s])=><tr key={k}><th scope="row">{k}</th><td>{v}</td><td>{s}</td></tr>)}</tbody></table></div>}
function Field({label,children}){return <label className="iv-field"><span>{label}</span>{children}</label>}
function InvestorContent({code,data,collab,project,scope,pick,refresh,currentUser}){
  const p=project,id=p?.id, cp=collab.projects?.find(x=>x.id===id), finance=Array.isArray(cp?.versions)
  const records=(data.records||[]).filter(x=>x.kind==='investment' && x.project_id===id)
  const last=[...records].sort((a,b)=>b.id-a.id)[0]
  const flows=last?.payload?.cashflows || [], irr=last?.result?.irr
  const items=(collab.items||[]).filter(i=>i.kind==='investment' && i.project_id===id)
  const receipts=items.filter(i=>i.status!=='draft'), versions=cp?.versions||[], version=versions.find(v=>v.id===cp.current_version_id)
  const evidence=p?.evidences||[], key=scope+':'+(id||0)+':'+code
  const [draft,setDraft]=useState(()=>read(key,{})),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const [guide,setGuide]=useState(()=>read(scope+':guide-open',true))
  const lock=useRef(false), navigate=useNavigate()
  const [params]=useSearchParams()
  const board=boards[code], frames=board.frames
  function set(k,v){setDraft(old=>({...old,[k]:v}));setMessage('')}
  function saveDraft(){try{localStorage.setItem(key,JSON.stringify(draft));setMessage('草稿已保存到本机。')}catch{setError('草稿保存失败，请重试。')}}
  const activeStep=Number(params.get('step'))
  const goto=(dest,text)=> <Link className="iv-button" to={withFlowStep(url(dest,id),resolveFlowStep(targets,stepDestination(dest),activeStep,0))}>{text}</Link>
  const projectSelect=data.projects.length?<Field label="评估项目"><select value={id||''} onChange={e=>pick(Number(e.target.value))}>{data.projects.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>:null
  const noProject=!id && <p className="iv-muted">暂无记录。请联系管理员分配项目职责。</p>
  const noFinance=id && !finance && <p className="iv-muted">缺少本项目财务与版本权限，请联系管理员。</p>
  const simple=(k,label,placeholder='',type='text')=><Field label={label}><input type={type} value={draft[k]??''} placeholder={placeholder} onChange={e=>set(k,e.target.value)}/></Field>
  const proof=<Field label="关联凭证"><select value={draft.proof||''} onChange={e=>set('proof',e.target.value)}><option value="">选择本项目凭证</option>{evidence.map(e=><option value={e.id} key={e.id}>{e.name}</option>)}</select></Field>
  const incoming=flows.reduce((n,x)=>n+Math.max(x.amount,0),0),outgoing=flows.reduce((n,x)=>n-Math.min(x.amount,0),0)
  const summaryRows=[['项目版本',version?'V'+version.version_no:'暂无记录',version?'已留痕':'待补齐'],['投入与回款',flows.length?flows.length+' 笔现金流':'日期及金额待补','待核验'],['回报与止损',Number.isFinite(irr)?'IRR '+rate(irr):'现金流不足，暂不展示 IRR',Number.isFinite(irr)?'已测算':'待补齐'],['保障凭证',last?.payload?.custody_reference || '托管与退出安排待确认','待核验']]
  const projectTable=<section className="iv-panel iv-assessment"><header><div><h3>{p?.name||'评估项目'}</h3><small>{!p?'暂无记录。请联系管理员分配项目职责。':!finance?'缺少本项目财务与版本权限。':'按当前身份读取；未核验项不显示为完成'}</small></div>{projectSelect}</header><GridTable headers={['评估事项','现状','材料状态']} rows={summaryRows}/></section>
  async function act(fn){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn()}catch(e){setError(apiErrorMessage(e,'保存失败，请重试。'))}finally{lock.current=false;setBusy(false)}}
  // Reuse request identifiers if the outcome is unknown, including after reloading a draft.
  function attempt(body){const k=key+':attempt',signature=JSON.stringify(body),old=read(k,null);if(old?.signature===signature)return old.id
    const rid=crypto.randomUUID();localStorage.setItem(k,JSON.stringify({signature,id:rid}));return rid}
  async function sendOpinion(){await act(async()=>{
    if(!finance || !draft.conditions?.trim() || !draft.recipient || !(draft.version||version?.id))throw new Error('请补齐投资条件、接收人和引用版本。')
    const body={kind:'investment',title:p.name+' · 投资意见',project_id:id,recipient_id:Number(draft.recipient),version_id:Number(draft.version||version.id),payload:{conditions:draft.conditions.trim(),...(draft.amount?{amount:Number(draft.amount)}:{})}}
    if(body.payload.amount!=null && (!Number.isFinite(body.payload.amount)||body.payload.amount<0))throw new Error('意向金额须为非负数。')
    localStorage.setItem(key,JSON.stringify(draft))
    const rid=attempt(body), response=await collaborationMutation('items',body,rid),item=response.data.data
    if(!item?.id || !item.revision)throw new Error('未收到草稿回执。')
    const sent=await collaborationMutation('items/'+item.id+'/actions',{action:'share',revision:item.revision},rid+'-send')
    if(sent.data?.data?.id!==item.id || !sent.data.data.status || sent.data.data.status==='draft')throw new Error('未收到发送回执，请重试。')
    localStorage.removeItem(key);localStorage.removeItem(key+':attempt');navigate(url('I04',id))
  })}
  async function cash(){await act(async()=>{
    if(!finance || !draft.date || !draft.amount?.trim() || !Number.isFinite(Number(draft.amount)) || Number(draft.amount)===0 || !evidence.some(e=>String(e.id)===draft.proof))throw new Error('请选择实际日期、项目凭证并填写非零金额。')
    const payload={...(last?.payload||{}),cashflows:[...flows,{date:draft.date,amount:Number(draft.amount)}],evidence_ids:[...new Set([...(last?.payload?.evidence_ids||[]),Number(draft.proof)])]}
    const rid=attempt({id,date:draft.date,amount:draft.amount,proof:draft.proof,revision:last?.revision})
    const saved=await decisionMutation('records',{kind:'investment',project_id:id,record_key:last?.record_key||rid,title:last?.title||p.name+' · 现金流',...(last?{revision:last.revision}:{}),payload},rid)
    if(!saved.data?.data?.id)throw new Error('未收到保存回执。')
    localStorage.removeItem(key);localStorage.removeItem(key+':attempt');navigate(url('I07',id));refresh()
  })}
  const roi=outgoing && incoming?rate((incoming-outgoing)/outgoing):'待补齐'
  const statuses={'I07':[roi,rate(irr),last?.payload?.exit_plan||'暂无记录'],
    'I07a':[roi,rate(irr),last?.payload?.exit_plan||'暂无记录'],
    'I09':['暂无已授权票务回执',evidence.length?evidence.length+' 份项目材料':'暂无记录',items.length?items.length+' 条投资意见':'暂无记录'],
    'I10':[last?.payload?.custody_reference||'暂无记录','暂无机构交易回执','待核验'],
    'I11':[money(last?.payload?.stop_loss_amount),'待独立审批',last?.payload?.exit_plan||'暂无记录']}
  const type=code==='I09D'?'I09':code
  return <>
    <header className="iv-title"><div><h2>{code==='I01'?'资方工作台':code==='I09D'?boards.I09.title:board.title}</h2><p>{code==='I03'?'表单内容可保存为草稿；发送失败可重试。':code==='I04'?'查看真实发送回执与处理状态。':'仅查看获授权项目；财务明细需具备本项目财务职责。'}</p></div>{code==='I01'&&goto('I02','查看项目')}</header>
    <InvestorSteps code={code} projectId={id ?? 0} />
    {code==='I01'&&<div className="iv-metrics">{[['评估项目',data.projects.length,'当前账号授权项目'],['待补材料',data.projects.reduce((n,x)=>n+(x.evidences||[]).filter(e=>e.status!=='verified').length,0),'现金流与保障凭证待核验'],['IRR',rate(irr),'不把预计收益当实际回款']].map(([k,v,h])=><section className="iv-panel" key={k}><small>{k}</small><strong>{v}</strong><small>{h}</small></section>)}</div>}
    {['I01','I02'].includes(code)&&<>{projectTable}{code==='I01'?<p className="iv-next">下一步：核对详情与材料，再执行本角色动作。 <Link to={url('I08',id)}>投资评估指引</Link></p>:<section className="iv-panel iv-source"><h3>来源与版本</h3><p>引用当前授权项目的测算版本与原始凭证，缺项需补充。</p>{goto('I03','提出投资意见')}</section>}</>}
    {code==='I08'&&<><section className="iv-panel"><button className="iv-link" aria-expanded={guide} onClick={()=>{setGuide(!guide);localStorage.setItem(scope+':guide-open',JSON.stringify(!guide))}}>三步操作指引 · {guide?'收起':'展开'}</button>{guide&&<ol className="iv-guide">{['选获授权项目','勾选关注：回报、止损、资金','核对来源后提交投资意见'].map(x=><li key={x}>{x}</li>)}</ol>}</section><div className="iv-split guide"><section className="iv-panel"><h3>本次想处理什么？</h3>{['回报','止损','资金安全'].map(x=><label key={x} className="iv-check"><input type="checkbox" checked={!!draft[x]} onChange={e=>{const v={...draft,[x]:e.target.checked};setDraft(v);localStorage.setItem(key,JSON.stringify(v))}}/>{x}</label>)}</section><section className="iv-panel"><h3>结果与来源</h3>{projectSelect}{noProject}<GridTable headers={['资料','现状','状态']} rows={summaryRows.slice(0,3)}/>{goto(draft['止损']?'I11':draft['资金安全']?'I10':draft['回报']?'I07':'I02','查看评估与补件')}</section></div></>}
    {code==='I03'&&<div className="iv-split"><section className="iv-panel iv-form"><h3>投资意见草稿</h3>{projectSelect}{noProject||noFinance}<Field label="投资条件 *"><textarea value={draft.conditions||''} onChange={e=>set('conditions',e.target.value)} placeholder="填写需补充的现金流或退出保障凭证"/></Field>{simple('amount','意向金额（元）','待确认，可留空','number')}
      <Field label="接收角色"><select value={draft.recipient||''} onChange={e=>set('recipient',e.target.value)}><option value="">选择主办方处理人</option>{(collab.members||[]).filter(m=>m.group_code==='Organizer').map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
      <Field label="引用版本"><select value={draft.version||version?.id||''} onChange={e=>set('version',e.target.value)}><option value="">选择已保存版本</option>{versions.map(v=><option key={v.id} value={v.id}>V{v.version_no}</option>)}</select></Field>
      <footer>{goto('I02','返回详情')}<button disabled={!finance||busy} onClick={saveDraft}>保存草稿</button><button className="iv-button" disabled={!finance||busy} onClick={sendOpinion}>发送投资意见</button></footer></section><section className="iv-panel"><h3>确认提交范围</h3><p>接收人：当前项目主办方</p><p>投资意见不代表签约或放款。双方须具备项目职责，发送后可查看处理回执。</p>{goto('I04','查看发送回执')}</section></div>}
    {code==='I04'&&<section className="iv-panel iv-receipt"><h3>处理回执</h3>{projectSelect}{receipts.length?<GridTable headers={['投资意见','处理人','处理状态']} rows={receipts.map(r=>[r.title,r.recipient_name||'待确认',statusText[r.status]||'待核验'])}/>:<p>暂无记录</p>}<p>主办方按授权处理；发送意见不等于签约或放款。</p><footer><Link to={'/collaboration?view=items'+(id?'&project='+id:'')}>查看投资协作</Link>{goto('I01','返回工作台')}</footer></section>}
    {statuses[type]&&<><div className="iv-strip">资方专属视图 · 按项目授权查看</div>
      <section className="iv-panel iv-input-panel"><header><h3>{frames['当前步骤所需资料'].labels[0]}</h3>{type!=='I07a' && data.projects.length>1 && projectSelect}</header>{noProject||noFinance}<div className="iv-fields">
      {type==='I07a'?<>{simple('date','现金流日期','','date')}{simple('amount','现金流金额（元）','投入为负，回款为正','number')}{projectSelect||<Field label="关联项目">暂无记录</Field>}{proof}</>:frames['当前步骤所需资料'].labels.filter((_,i)=>i%2===1).map((label,i)=>{
        if(type==='I09'&&i===1)return <div key={label}>{proof}</div>
        if((type==='I10' && [0,3].includes(i)) || (type==='I09' && [0,2].includes(i)))return <Field key={label} label={label}><span className="iv-readonly">{type==='I10'&&i===0 ? (last?.payload?.custody_reference||'暂无机构回执') : type==='I09'&&i===2 ? '暂无已授权票务回执' : frames['当前步骤所需资料'].labels[2*i+2]}</span></Field>
        if(type==='I11'&&i===2)return <Field key={label} label={label}><div className="iv-pair"><select aria-label="预案责任人" disabled={!finance} value={draft.owner||''} onChange={e=>set('owner',e.target.value)}><option value="">选择成员</option>{collab.members?.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select><input type="date" aria-label="预案期限" disabled={!finance} value={draft.deadline||''} onChange={e=>set('deadline',e.target.value)}/></div></Field>
        return <Field key={label} label={label}><input value={draft[label]||''} placeholder={frames['当前步骤所需资料'].labels[2*i+2]} onChange={e=>set(label,e.target.value)} disabled={!finance}/></Field>
      })}</div></section>
      <section className="iv-panel iv-results"><h3>结果、证据与下一步处理</h3><GridTable headers={['处理项','当前数据／状态','依据与动作']} rows={statuses[type].map((v,i)=>[frames['数据结果与处理动作'].labels[4+i*3],v,frames['数据结果与处理动作'].labels[6+i*3]])}/></section>
      <section className="iv-panel iv-bound"><h3>资料待核验</h3><p>{frames['阻塞条件与下一步'].labels[1]}</p><p>{frames['阻塞条件与下一步'].labels[2]}</p>{type==='I09'&&goto('I09D','打开尽调数据助手')}</section>
      <footer className="iv-actions"><button className="iv-button" disabled={!finance||busy} onClick={type==='I07a'?cash:saveDraft}>{type==='I07a'?'保存现金流记录':'保存草稿'}</button>{goto(nextBoard[code],{I07:'录入现金流凭证',I07a:'返回回报测算',I09:'核对资金监管',I09D:'核对资金监管',I10:'查看退出预案',I11:'提交投资意见'}[code])}</footer></>}
    {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
  </>
}
export default function InvestorBoard({initialCode,currentUser}){
  const {code:param}=useParams(),code=initialCode||param||'I01',[qs,setQs]=useSearchParams()
  const [state,setState]=useState({}),[revision,setRevision]=useState(0),[drawer,setDrawer]=useState(code==='I09D')
  const scope='ruiyin:investor:'+currentUser?.id+':'+read('starhub-tenant',{})?.id
  useEffect(()=>{let active=true;setState({});Promise.all([getDecisionWorkspace(),getCollaboration()]).then(([d,c])=>{
    if(active)setState({data:d.data.data,collab:c.data.data})}).catch(e=>{if(active)setState({error:apiErrorMessage(e,'加载失败，请重试')})});return()=>{active=false}},[scope,revision])
  useEffect(()=>setDrawer(code==='I09D'),[code])
  const projects=state.data?.projects||[],wanted=qs.get('project')||read(scope+':project',null)
  const project=projects.find(p=>p.id===Number(wanted))||projects[0]
  function pick(id){localStorage.setItem(scope+':project',JSON.stringify(id));setQs(prev=>{
    const next=new URLSearchParams(prev);next.set('project',String(id));return next
  })}
  return <div className="iv-board" data-pen-node={boards[code]?.id} data-pen-code={code}>
    {state.error?<p role="alert">{state.error} <button onClick={()=>setRevision(r=>r+1)}>重试</button></p>:!state.data?<p role="status">正在读取资方资料…</p>:<InvestorContent key={scope+':'+code+':'+project?.id} {...{code,data:state.data,collab:state.collab,project,scope,pick,currentUser}} refresh={()=>setRevision(r=>r+1)}/>}
    {createPortal(<AssistantTab open={drawer} onOpen={()=>setDrawer(true)}/>,document.body)}
    {drawer&&<AssistantDrawer onClose={()=>setDrawer(false)}>{project?<HarnessChat key={project.id} projectId={project.id}/>:<HarnessChat />}</AssistantDrawer>}
  </div>
}
