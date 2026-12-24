import {roleFlow} from '../../../ip_actor_uniapp_x/services/roleFlow'
const {labels:flowLabels,targets:roleTargets,stage:roleStage}=roleFlow('Audience','web')
import {useEffect,useRef,useState} from 'react'
import {useLocation,useNavigate} from 'react-router-dom'
import API from '../api'
import {getAuthHeaders,apiErrorMessage} from '../httpClient'
import {AssistantDrawer,AssistantTab,AssistantProjectPicker} from '../components/DataAssistant'
import AudienceDemand from '../components/AudienceDemand'
import {audienceScene,emptyData,loadAudience,detailModel,command,titles,steps,links} from '../../../ip_actor_uniapp_x/services/audience'

import './audienceBoard.css'

export default function AudienceBoard({code,scope}){
 const base=code.replace(/D$/,''),nav=useNavigate(),{pathname,search}=useLocation(),key='ruiyin:audience:'+scope
 const [f,set]=useState(()=>{let v;try{v=JSON.parse(localStorage.getItem(key))}catch{}return {...v,...(pathname.startsWith('/show/')?{show:pathname.split('/')[2]}:{})}})
 const defaultPanel=['/artist','/audience/reservations','/collaboration','/preferences'].includes(pathname)?'edit':pathname==='/audience/demand'?'demand':''
 const [panel,open]=useState(defaultPanel),[drawer,draw]=useState(code==='C12D'),[data,fill]=useState(null),[err,fail]=useState(''),[notice,tell]=useState(''),[rev,reload]=useState(0),[busy,wait]=useState(false)
 const lock=useRef(false),dialog=useRef(null)
 useEffect(()=>{let live=true;const c=new AbortController();fail('');loadAudience(async path=>(await API.get(path,{headers:getAuthHeaders(),signal:c.signal})).data.data).then(d=>{if(live)fill(d)}).catch(e=>{if(live){fail(apiErrorMessage(e,'加载失败，请重试'));fill(null)}});return()=>{live=false;c.abort()}},[rev,key])
 useEffect(()=>{if(panel){const el=dialog.current;if(el?.showModal)el.showModal();else el?.setAttribute('open','');return()=>el?.close?.()}},[panel])
 const d=data||emptyData(), scene=audienceScene('web',code,d,f),model=detailModel(base,d,f)
 function save(v){set(v);localStorage.setItem(key,JSON.stringify(v))}
 function change(k,v){save({...f,[k]:v,req:null});tell('')}
 function go(c){nav('/workbench/'+c)}
 async function act(a){
 if(lock.current)return
 if(titles[a]){go(a);return}if(a.startsWith('show:')){change('show',a.slice(5));go('C02');return}
 if(a==='links'||a==='edit'){open(a);return}if(a==='guide'){change('fold',!f.fold);return}
 if(a.startsWith('interest:')){change('interest',a.slice(9)===f.interest?'':a.slice(9));return}
 if(a==='save'){save(f);tell('草稿已保存在当前设备。');return}
 if(!data)return
 lock.current=true;wait(true);tell('')
 try{const req=f.req?.act===a?f.req.key:crypto.randomUUID(),[path,body]=command(a,d,f,req);save({...f,req:{act:a,key:req}})
 const result=(await API.post(path,body,{headers:getAuthHeaders()})).data.data
 save({...f,req:null,...(a==='reserve'?{receipt:result.order_id,name:'',phone:''}:a==='checkin'?{content:'',public:''}:{})})
 if(a==='reserve'){go('C04');return}tell('已保存');reload(r=>r+1)
 }catch(e){tell(e.response?apiErrorMessage(e,'操作失败，请重试'):e.message)}finally{lock.current=false;wait(false)}}
 const current=roleStage(base,new URLSearchParams(search).get('step'))
 return <div className="ap-board au-board" data-pen-code={code} data-pen-node={scene.id}>
 {err?<p role="alert">{err} <button onClick={()=>reload(r=>r+1)}>重试</button></p>:!data?<p role="status">正在加载观众资料…</p>:<div className="ap-canvas" style={{minHeight:scene.h-85}}>
 {scene.nodes.map(n=>{const props={'data-node':n.id,style:n.style,className:'ap-'+n.k}
 if(n.k==='steps')return <div key={n.id} {...props} className="iv-board ap-steps"><nav className="iv-steps"><div>{flowLabels.map(([l,s],i)=><button key={l} className={current===i+1?'current':''} onClick={()=>nav('/workbench/'+roleTargets[i]+'?step='+(i+1))}><strong>{i+1} {l}</strong><small>{s}</small></button>)}</div><small>当前：{flowLabels[current-1]?.join(' · ')}</small></nav></div>
 if(n.act)return <button key={n.id} {...props} type="button" aria-hidden={n.k==='rectangle'||undefined} tabIndex={n.k==='rectangle'?-1:undefined} onClick={()=>act(n.act)}>{n.text}</button>
 return n.k==='text'&&n.y===86?<h2 key={n.id} {...props}>{n.text}</h2>:<div key={n.id} {...props}>{n.text}</div>})}</div>}
 {!panel&&notice&&<p className="ap-toast" role="status">{notice}</p>}
 <AssistantTab open={drawer} onOpen={()=>draw(true)}/>{drawer&&<AssistantDrawer onClose={()=>{draw(false);if(code==='C12D')go('C12')}}><section className="au-help"><h3>怎么找到官方购票和退改？</h3><p>预约回执不能用于入场。只有取得官方订单授权后才能查看电子票和退改状态。</p><button onClick={()=>go('C08')}>查看官方票夹</button></section><AssistantProjectPicker storageKey={key+':project'}/></AssistantDrawer>}
 {panel&&<dialog className="ap-detail au-detail" ref={dialog} onCancel={()=>open('')}><button onClick={()=>open('')}>关闭</button><h2>{panel==='demand'?'地区呼声榜':pathname==='/audience/reservations'?'我的预约登记':base==='C04'?'预约回执':scene.title}</h2>
 {panel==='demand'?<AudienceDemand/>:panel==='edit'&&data?<><div className="au-fields">{model.fields.map(([k,label,type,opts])=><label key={k}>{label}{type==='select'?<select value={f[k]??opts[0]?.[0]??''} onChange={e=>change(k,e.target.value)}>{opts.map(([id,l])=><option key={id} value={id}>{l}</option>)}</select>:<input type={type} value={f[k]??(k==='year'?new Date().getFullYear():'')} onChange={e=>change(k,e.target.value)}/>}</label>)}</div><div className="au-actions">{model.buttons.map(b=><button key={b.act} disabled={busy} onClick={()=>act(b.act)}>{b.label}</button>)}</div>{model.rows.length?model.rows.map((r,i)=><article key={i}><strong>{r.v}</strong>{r.action?<button disabled={busy} onClick={()=>act(r.action)}>{r.label||'查看详情'}</button>:<span>{r.label}</span>}</article>):<p>暂无记录</p>}
 </>:null}{panel==='edit'&&err&&<button onClick={()=>reload(r=>r+1)}>{err} · 重试</button>}
 {notice&&<p role="status">{notice}</p>}<div className="au-actions">{(panel==='links'?Object.keys(links):links[base]).map(k=><button key={k} onClick={()=>go(k)}>{titles[k]}</button>)}</div></dialog>}
 </div>
}
