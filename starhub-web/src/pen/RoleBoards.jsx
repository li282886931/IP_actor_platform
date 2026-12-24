import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import API from '../api'
import { getAuthHeaders } from '../httpClient'
import { ArtistSteps } from './ArtistBoard'
import { InvestorSteps } from './InvestorBoard'

function useBoard(path) {
  const [state,setState]=useState({loading:true}),[attempt,setAttempt]=useState(0)
  useEffect(()=>{
    const controller=new AbortController()
    setState({loading:true})
    API.get(path,{headers:getAuthHeaders(),signal:controller.signal}).then(r=>{
      if(!controller.signal.aborted)setState({data:r.data.data})
    }).catch(e=>{if(!controller.signal.aborted)setState({error:e.response?.status===403?'缺少当前资料访问权限，请联系管理员。':'加载失败，请重试'})})
    return ()=>controller.abort()
  },[path,attempt])
  return {...state,retry:()=>setAttempt(n=>n+1)}
}
function State({state}) {return state.loading?<p role="status">正在加载…</p>:state.error?<p role="alert">{state.error} <button className="button button-secondary" onClick={state.retry}>重试</button></p>:null}
function sourceUrl(value){try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)?u.href:null}catch{return null}}

export function SourceReviewBoard(){
  const state=useBoard('/workspaces/source-review'),[query,setQuery]=useState(''),[status,setStatus]=useState('')
  const rows=(state.data?.assets || []).filter(a=>(!query || a.source_name.includes(query))&&(!status || a.status===status))
  return <><section className="pen-glass pen-admin-sources"><div className="panel-heading"><h3>来源核验与案例艺人资料</h3><span>只读来源台账</span></div>
    <div className="pen-operation-filters"><label>搜索来源<input value={query} onChange={e=>setQuery(e.target.value)}/></label><label>核验状态<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">全部</option><option value="verified">已核验</option><option value="needs_review">待核验</option></select></label></div>
    <State state={state}/>{state.data && <div className="pen-table-scroll"><table className="pen-operation-table"><thead><tr><th>来源</th><th>资料类型</th><th>采集时间</th><th>状态</th><th>记录</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td>{row.source_name}</td><td>{row.asset_type}</td><td>{row.captured_at || '日期待确认'}</td><td>{row.status==='verified'?'已核验':'待核验'}</td><td>{sourceUrl(row.source_uri)?<a href={sourceUrl(row.source_uri)} target="_blank" rel="noreferrer">查看来源</a>:'暂无链接'}</td></tr>)}</tbody></table>{!rows.length && <p className="pen-empty">暂无记录</p>}</div>}
  </section><section className="pen-glass"><p>内部项目绩效评估需另行补齐真实履约与结算资料。</p></section></>
}

export function ArtistMaterialsBoard(){
  const state=useBoard('/workspaces/artist'),artist=state.data?.artist
  return <><ArtistSteps code="A08"/><section className="pen-glass pen-artist-inputs"><h3>所需资料 · 点选优先，缺项可存草稿</h3><State state={state}/>{state.data && <dl className="pen-source-facts">{[['关联艺人',artist?.name],['音乐风格',artist?.tags],['作品与活动来源',artist?.profile?.source]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{typeof value==='string'?value:'待补齐'}</dd></div>)}</dl>}
    {!state.loading && !state.error && !artist && <p>尚未关联艺人资料。<Link to="/collaboration">填写我的艺人资料</Link>，发送后由管理员核验建档。</p>}
  </section><section className="pen-glass pen-artist-results"><h3>结果、证据与下一步处理</h3>{(state.data?.projects || []).map(p=><article key={p.id}><strong>{p.name}</strong><p>{p.city || '城市待确认'} · {p.schedule || '档期待确认'}</p></article>)}{!state.data?.projects?.length && <p>暂无记录</p>}<Link className="button button-secondary" to="/workbench/A02">查看演出机会</Link></section>
  <section className="pen-glass pen-artist-verification"><h3>资料待核验</h3><p>作品、粉丝活动与商务资料需核对来源和授权；无资料时保留缺项。</p></section></>
}

export function InvestorOverviewBoard(){
  const state=useBoard('/decision/workspace'),projects=state.data?.projects || []
  const [selected,setSelected]=useState('')
  const project=projects.find(p=>String(p.id)===selected)||projects[0]
  return <><InvestorSteps code="I01" projectId={project?.id ?? 0}/><div className="pen-project-metrics pen-investor-metrics">{[['评估项目',state.data?projects.length:'—'],['待补材料',state.data?projects.reduce((n,p)=>n+(p.evidences || []).filter(e=>e.status!=='verified').length,0):'—'],['IRR','待测算']].map(([label,value])=><section className="pen-glass" key={label}><span>{label}</span><strong>{value}</strong><small>{label==='IRR'?'需资金流与回款参数':'当前账号授权项目'}</small></section>)}</div>
  <section className="pen-glass pen-investor-project"><div className="panel-heading"><h3>{project?.name || '评估项目'}</h3><label>选择项目<select value={project?.id || ''} onChange={e=>setSelected(e.target.value)}><option value="">请选择项目</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div><State state={state}/>{state.data && (project?<><dl className="pen-source-facts">{[['城市',project.city],['档期',project.schedule],['场馆',project.venue]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v || '待确认'}</dd></div>)}</dl><p>风险 {(project.risks || []).length} 项；财务结果需核验真实参数。</p><Link className="button button-secondary" to="/workbench/I02">查看评估项目</Link></>:<p>暂无记录</p>)}</section></>
}
