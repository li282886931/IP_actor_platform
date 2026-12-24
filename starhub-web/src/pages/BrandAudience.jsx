import {useState,useCallback} from 'react'
import {getBrandAudience} from '../api'
import {useWorkspace,WorkspaceState} from './workspaceSupport'

export default function BrandAudience({ initialSources = false, embedded = false }){
  const [month,setMonth]=useState('')
  const [sources,setSources]=useState(initialSources)
  const load=useCallback(()=>getBrandAudience(month),[month])
  const state=useWorkspace(load)
  const data=state.data
  return <div className="page-stack role-workspace">
    <section className="page-lead"><div>{!embedded && <h2>受众洞察</h2>}<p>查看当前客户空间中，观众希望在哪些城市、哪个月看演出。</p></div>
      <label className="field"><span>意向观演月份</span><input type="month" value={month || data?.month || ''} onChange={e=>setMonth(e.target.value)}/></label></section>
    {state.status!=='success'?<WorkspaceState {...state}/>:<section className="panel brand-materials"><h3>城市观演意向</h3>
      {data.cities.length ? <><p>{data.month} · {data.people} 位观众登记了 {data.intents} 条意向，涉及 {data.cities.length} 个城市。</p>
        <div className="brand-materials-scroll"><table aria-label="观众意向城市分布"><thead><tr><th>意向城市</th><th>登记人数</th><th>有效意向条数</th></tr></thead>
        <tbody>{data.cities.map(r=><tr key={r.city}><th scope="row">{r.city}</th><td>{r.people}</td><td>{r.intents}</td></tr>)}</tbody></table></div></>:<p className="state-panel">暂无记录</p>}
      <p className="role-disclosure">来源：观众主动登记的有效“想看”意向。总人数按账号去重，同一观众可登记多个城市。意向不代表已购票或实际到场。</p>
    </section>}
    <section className="panel"><h3>客群画像与样本来源</h3>
      <button type="button" className="button button-secondary" aria-expanded={sources} onClick={()=>setSources(!sources)}>{sources?'收起样本来源':'查看样本来源'}</button>
      {sources && <div className={embedded?'bp-source-drawer':''} role={embedded?'dialog':undefined} aria-label="样本来源"><button hidden={!embedded} type="button" onClick={()=>setSources(false)}>关闭样本来源</button><dl><dt>观演意向登记</dt><dd>{data?.month || '—'} · {data?.people ? `${data.people} 位登记观众` : '暂无记录'}</dd>
        <dt>授权购票样本、问卷与社交画像</dt><dd>暂无授权画像记录。年龄、消费和兴趣比例不从观演意向或公开搜索推算。</dd></dl></div>}
    </section>
  </div>
}
