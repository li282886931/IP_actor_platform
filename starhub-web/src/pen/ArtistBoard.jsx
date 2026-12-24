import {roleFlow} from '../../../ip_actor_uniapp_x/services/roleFlow'
const {labels:flowLabels,targets:roleTargets,stage:roleStage}=roleFlow('Artist','web')
import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Link,useNavigate,useSearchParams} from 'react-router-dom'
import API from '../api'
import CollaborationWorkspace from '../pages/CollaborationWorkspace'
import {getAuthHeaders,apiErrorMessage} from '../httpClient'
import {AssistantDrawer,AssistantTab} from '../components/DataAssistant'
import HarnessChat from '../components/HarnessChat'
import manifest from './manifest.json'
import {artistBoard,artistBoardIntro,artistCommand,loadArtistBoard,next,titles} from '../../../ip_actor_uniapp_x/services/artistBoards'
import {resolveFlowStep,withFlowStep} from '../../../ip_actor_uniapp_x/services/projectFlow'
import './investorBoard.css'
import {penScene,penStyle} from '../../../ip_actor_uniapp_x/services/artistPen'
import './artistPen.css'

function read(key, fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
const stepTargets=roleTargets

const go=c=>'/workbench/'+c
const profileEdit='/performer/profile?edit=1'
export function ArtistSteps({code}){
  const [params]=useSearchParams()
  const base=code==='A10D'?'A10':code
  const current=roleStage(base,params.get('step'))
  return <nav className="iv-steps" aria-label="项目阶段"><div>{flowLabels.map(([title,caption],i)=>
    <Link key={title} className={i+1===current?'current':undefined} aria-current={i+1===current?'step':undefined}
      to={withFlowStep(go(stepTargets[i]),i+1)}><strong>{i+1} {title}</strong><small>{caption}</small></Link>
  )}</div>{current>0&&<small>当前：{flowLabels[current-1].join(' · ')}</small>}</nav>
}
export default function ArtistBoard({code,currentUser}){
  const [params]=useSearchParams()
  const base=code==='A10D'?'A10':code, scope='ruiyin:artist:'+currentUser.id+':'+read('starhub-tenant',{}).id+':'+base
  const [draft,setDraft]=useState(()=>read(scope,{})),[data,setData]=useState(null),[error,setError]=useState(''),[feedback,feedbackSet]=useState(''),[rev,refresh]=useState(0),[busy,setBusy]=useState(false),[drawer,setDrawer]=useState(code==='A10D'),[project,choose]=useState('')
  const [collapsed,collapse]=useState(()=>read(scope+':collapsed',false))
  const lock=useRef(false), navigate=useNavigate()
  useEffect(()=>{let active=true;const ctrl=new AbortController()
    setError('');loadArtistBoard(base,async path=>(await API.get(path,{headers:getAuthHeaders(),signal:ctrl.signal})).data.data).then(d=>{if(active)setData(d)}).catch(e=>{if(active){setData(null);setError(apiErrorMessage(e,'加载失败，请重试'))}})
    return()=>{active=false;ctrl.abort()}},[base,rev])
  function save(v){setDraft(v);localStorage.setItem(scope,JSON.stringify(v))}
  function change(k,value){save({...draft,...(k==='item'?{note:'',proof:''}:{}),[k]:value,requestKey:null});feedbackSet('')}
  const board=data&&artistBoard(base,data,draft,currentUser.id)
  const scene=data&&penScene('web',code,data,draft,currentUser.id)
  const allowed=data?.workspace.projects||[], activeProject=allowed.find(p=>String(p.id)===String(project))||(allowed.length===1?allowed[0]:null)
  const [detail,openDetail]=useState(false)
  function penAction(action){
    if(action==='profile'){navigate(profileEdit);return}
    if(action==='next'){navigate(go(base==='A08'?'A09':base==='A09'?'A10':'A02'));return}
    if(action==='goal'){navigate(go(draft.goal||'A02'));return}
    if(action==='guide'){collapse(!collapsed);localStorage.setItem(scope+':collapsed',JSON.stringify(!collapsed));return}
    if(action.startsWith('pick:')){change('goal',action.slice(5));return}
    if(action==='detail'||action==='submit'){openDetail(true);return}
    if(action==='draft'){act({action});return}
    navigate(go(action))
  }
  const intro=artistBoardIntro[base]
  async function act(a){
    if(a.to){navigate(go(a.to));return}
    if(a.action==='draft'){save(draft);feedbackSet('草稿已保存在当前设备。');return}
    if(lock.current)return
    lock.current=true;setBusy(true);setError('');feedbackSet('')
    try{const key=draft.requestKey||crypto.randomUUID(),[path,body]=artistCommand(a.action,board.item,draft,key)
      save({...draft,requestKey:key});await API.post(path,body,{headers:getAuthHeaders()});save({});feedbackSet('已保存。');refresh(v=>v+1)
      if(a.action==='submit')navigate(go('A04'))
    }catch(e){setError(e.response?apiErrorMessage(e,'操作失败，请重试'):e.message)}finally{lock.current=false;setBusy(false)}
  }
  const nav=c=><Link key={c} className="iv-button" to={go(c)}>{titles[c]}</Link>
  const controls=board&&<>{board.fields.map(f=><label className="iv-field" key={f.key}><span>{f.label}</span>{f.opts?<select disabled={busy} value={draft[f.key]??f.opts[0]?.[0]??''} onChange={e=>change(f.key,e.target.value)}>{f.opts.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>:f.type==='textarea'?<textarea disabled={busy} value={draft[f.key]||''} onChange={e=>change(f.key,e.target.value)}/>:<input type={f.type} disabled={busy} value={draft[f.key]||''} onChange={e=>change(f.key,e.target.value)}/>}</label>)}
    <footer>{board.actions.map(a=><button className="iv-button primary" disabled={busy} key={a.label} onClick={()=>act(a)}>{a.label}</button>)}</footer></>
  function section(p,i){return <section className="iv-panel" key={p.title+':'+i}><h3>{p.title}</h3>
    {base==='A02'&&!i&&board.fields.length>0&&controls}
    {p.rows.length?<div className="iv-scroll"><table aria-label={p.title}><tbody>{p.rows.map(([a,b,c],j)=><tr key={j}><th scope="row">{a}</th><td>{b}</td><td>{c}</td></tr>)}</tbody></table></div>:<p>暂无记录</p>}{p.note&&<p>{p.note}</p>}
    {base==='A08'&&!i&&<Link className="iv-button primary" to={profileEdit}>{data.workspace.artist?'申请更正艺人资料':'填写我的艺人资料'}</Link>}
    {base==='A02'&&i===1&&<Link className="iv-button" to={go('A03')}>进入履约任务</Link>}</section>}
  const panelContent=<>
    <header className="iv-title"><div><h2>{titles[code]}</h2><p>{intro||'本人艺人资料与获授权的演出项目'}</p></div></header>
    <ArtistSteps code={code} />
    {error&&<p role="alert">{error} <button onClick={()=>refresh(v=>v+1)}>重试</button></p>}
    {!data&&!error&&<p role="status">{base==='A02'?'正在加载演出邀请与履约任务…':'正在加载艺人资料…'}</p>}
    {board&&<>{base==='A01'?<><div className="iv-metrics">{board.panels[0].rows.map(([k,v])=><section className="iv-panel" key={k}><h3>{k}</h3><strong>{v}</strong></section>)}</div>{section(board.panels[1],1)}</>:
    base==='A07'?<><section className="iv-panel"><button className="iv-link" aria-expanded={!collapsed} onClick={()=>{collapse(!collapsed);localStorage.setItem(scope+':collapsed',JSON.stringify(!collapsed))}}>三步操作指引 · {collapsed?'展开':'收起'}</button>{!collapsed&&<ol>{board.panels[0].rows.map(([k,v])=><li key={k}>{v}</li>)}</ol>}</section><div className="iv-split guide"><section className="iv-panel">{controls}</section>{section(board.panels[1],1)}</div></>:
    ['A03','A06'].includes(base)?<div className="iv-split"><section className="iv-panel iv-form"><h3>{base==='A03'?'提交表单':'参数与材料'}</h3>{!board.fields.length&&<p>暂无分派给我的可提交任务</p>}{controls}</section><div>{board.panels.map(section)}</div></div>:
    <>{base!=='A02'&&(board.fields.length>0||board.actions.length>0)&&<section className="iv-panel iv-input-panel"><h3>{({A09:'候选范围',A10:'城市与日期'})[base]}</h3>{controls}</section>}{board.panels.map(section)}</>}
    {feedback&&<p role="status">{feedback}</p>}<footer>{next[code].filter(c=>base!=='A02'||c!=='A03').map(nav)}</footer></>}
  </>
  if(base==='A08' && params.get('edit')==='1')return <div className="artist-board ap-board" data-pen-code="A08">
    <div className="ap-related-actions"><Link className="button button-secondary" to="/performer/profile">返回我的资料</Link></div>
    <CollaborationWorkspace role="Artist" currentUser={currentUser} itemKind="profile_change" embedded />
  </div>
  return <div className="artist-board ap-board" data-pen-code={code} data-pen-node={manifest.web.find(p=>p.code===code)?.id}>
    {['A01','A08','A10'].includes(base) && <div className="ap-related-actions">
      <Link className="button button-secondary" to={go(base==='A01'?'A11':'A13')}>{base==='A01'?'新人入驻 · 找演出机会':base==='A08'?'用名片找机会':'浏览主办方公开招募'}</Link>
    </div>}
    {base==='A01' && data && !data.workspace.artist && <section className="panel ap-artist-setup" aria-labelledby="artist-setup-heading">
      <div><h3 id="artist-setup-heading">尚未关联艺人资料</h3><p>填写艺名和个人介绍，发送后由管理员核验并关联到当前账号。</p></div>
      <Link className="button button-primary" to={profileEdit}>填写艺人资料</Link>
    </section>}
    {!scene?panelContent:<div className="ap-canvas" style={{minHeight:scene.h-85}}>
      {scene.nodes.map(n=>{
        const style=Object.fromEntries(penStyle(n,scene).split(';').map(s=>s.split(/:(.*)/s).slice(0,2)).map(([k,v])=>[k.replace(/-([a-z])/g,(_,v)=>v.toUpperCase()),v]))
        if(n.kind==='steps')return <div key={n.id} data-node={n.id} className="iv-board ap-steps" style={style}><ArtistSteps code={code}/></div>
        if(n.kind==='text'&&!n.text)return null
        let value=n.text
        if(n.kind==='text'&&n.act?.startsWith('pick:'))value=((draft.goal||'A02')===n.act.slice(5)?'✓ ':'□ ')+value.replace(/^[✓□]\s*/,'')
        if(collapsed&&n.group==='三步操作指引'&&n.kind==='text')value=n.text==='核对本人身份'?'展开三步指引':''
        const props={'data-node':n.id,'data-panel':n.kind==='frame'?n.group:undefined,style,className:'ap-'+n.kind}
        if(n.kind==='text' && n.act && (n.value==='填写我的资料'||/^A\d/.test(n.act)))return <Link key={n.id} {...props} aria-label={value==='填写我的资料'?'填写我的艺人资料':value} to={n.act==='profile'?profileEdit:go(n.act)}>{value}</Link>
        if(n.kind==='text' && (n.y===86||n.value===titles[code]))return <h2 key={n.id} {...props}>{value}</h2>
        if(n.act)return <button key={n.id} {...props} type="button" tabIndex={n.kind==='rectangle'?-1:undefined} aria-hidden={n.kind==='rectangle'||undefined} aria-label={n.label||value} disabled={busy} onClick={()=>penAction(n.act)}>{value}</button>
        return <div key={n.id} {...props}>{value}</div>
      })}
    </div>}
    {base==='A06'&&<div className="ap-related-actions" aria-label="艺人资料">
      <Link className="button button-secondary" to="/performer/profile">我的资料</Link>
    </div>}
    {feedback&&!detail&&<p className="ap-toast" role="status">{feedback}</p>}
    {detail&&<ArtistDetail close={()=>openDetail(false)}>{panelContent}</ArtistDetail>}
    {createPortal(<AssistantTab open={drawer} onOpen={()=>setDrawer(true)}/>,document.body)}
    {drawer&&<AssistantDrawer onClose={()=>code==='A10D'?navigate(withFlowStep(go('A10'),roleStage('A10',params.get('step')))):setDrawer(false)}>
      {allowed.length>1&&<label>切换已授权项目<select value={project} onChange={e=>choose(e.target.value)}><option value="">请选择</option>{allowed.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      {activeProject?<><p>{activeProject.name}</p><HarnessChat projectId={activeProject.id} key={activeProject.id}/></>:<div className="ap-assistant-empty">
        <p className="ap-status">{!data?'正在读取项目…':allowed.length?'请选择已授权项目':'暂无已分配项目'}</p><h3>这座城市有演出机会吗？</h3>
        <p>通用问答可直接使用</p><section><h3>正式结果与缺项</h3><p>项目须由管理员分配，且项目艺人须与本人档案一致。</p></section>
        <section><h3>来源与核验状态</h3><p>可在城市机会页查看本人已登记的需求信号。关注与候补不代表销量。</p></section><Link to={go('A10')} onClick={()=>setDrawer(false)}>查看城市资料</Link>
        <HarnessChat /></div>}
    </AssistantDrawer>}
  </div>
}
function ArtistDetail({close,children}){
  const ref=useRef(null)
  useEffect(()=>{const el=ref.current;el.showModal?.();if(!el.open)el.setAttribute('open','');return()=>el.close?.()},[])
  return createPortal(<dialog className="ap-detail" ref={ref} aria-label="查看资料与处理" onCancel={close}><button type="button" onClick={close}>关闭</button><div className="iv-board">{children}</div></dialog>,document.body)
}
