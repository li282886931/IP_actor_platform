import { useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { activityText, projectDynamics } from '../../../ip_actor_uniapp_x/services/projectDynamics'
import activitySpeaker from '../../../ip_actor_uniapp_x/static/icons/activity-speaker.svg'
import { flowLabels, resolveFlowStep, withFlowStep } from '../../../ip_actor_uniapp_x/services/projectFlow'

const stages = { initiation:'立项阶段', approval:'报批', sponsorship:'招商', ticketing:'开票', execution:'执行', review:'复盘' }
const types = { concert:'演唱会', festival:'音乐节', show:'专场演出' }
const targets = ['/workbench/B02','/workbench/B03','/workbench/B04','/artist',
  '/operations/decision','/workbench/B32','/workbench/B36','/workbench/B24']
const relatedSteps = {B00:1,B01:1,B11:1,B12:1,B27:1,B29:1,B19:4,B28:5,B30:6,B10:7,B39:8}
export function ProjectSteps({ current }) {
  const {pathname} = useLocation()
  const [params] = useSearchParams()
  const path=pathname.replace(/\/$/,'') || '/'
  const index=targets.indexOf(path)
  const fallback=index>=0?index+1:(relatedSteps[path.split('/')[2]] || (current ?? 0)+1)
  const step=resolveFlowStep(targets,path,params.get('step'),fallback)
  return <nav className="pen-project-steps" aria-label="八步项目导航">{flowLabels.map(([title,hint],index)=>
    <Link key={title} aria-current={step===index+1?'step':undefined} to={withFlowStep(targets[index],index+1)}>
      <strong>{index+1} {title}</strong><small>{hint}</small>
    </Link>)}<span className="pen-project-step-status">当前：{flowLabels[step-1].join(' · ')}</span></nav>
}

export function ProjectActivity({ projects, onChoose, loading, error, onRetry }) {
  const groups=projectDynamics(projects)
  return <details className="pen-activity">
    <summary>
      <span className="pen-activity-title"><img src={activitySpeaker} width="20" height="16" alt="" />项目动态</span>
      {groups.map(({key,label,projects})=><span className={'pen-activity-group '+key} key={key}>
        <strong>{label}</strong><span>{loading?'正在加载…':error?'加载失败':activityText(projects)}</span>
      </span>)}
      <span className="pen-activity-more">查看全部</span>
    </summary>
    <div className="pen-activity-details">
      {error ? <button className="button button-secondary" onClick={onRetry}>加载失败，请重试</button> :
        groups.map(group=><section key={group.key}><h3>{group.label}</h3>{group.projects.length ?
          group.projects.map(project=><Link key={project.id} to="/workbench/B12" onClick={()=>onChoose(project.id)}>{project.name}</Link>) :
          <p>{loading?'正在加载…':'暂无记录'}</p>}</section>)}
    </div>
  </details>
}

const PAGE_SIZE=12
export default function ProjectOperations({ projects, onChoose, loading, error, showSummary = true, onRetry }) {
  const [filter,setFilter]=useState({stage:'',type:'',city:''})
  const [page,setPage]=useState(1)
  const options=key=>Array.from(new Set(projects.map(p=>p[key]).filter(Boolean)))
  const filtered=projects.filter(p=>Object.entries(filter).every(([key,value])=>!value||p[key]===value))
  const totalPages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE)), current=Math.min(page,totalPages)
  const latestReports=projects.map(p=>p.reports?.[0]).filter(Boolean)
  const today=new Date().toLocaleDateString('sv-SE')
  const upcoming=projects.filter(p=>/^\d{4}-\d{2}-\d{2}/.test(p.schedule||'')&&p.schedule.slice(0,10)>=today)
    .sort((a,b)=>a.schedule.localeCompare(b.schedule))[0]
  const metrics=[
    ['项目数量',projects.length,'当前空间 / 授权项目'],
    ['待补资料',projects.filter(p=>p.status==='pending_input'||p.reports?.[0]?.result?.status==='pending_input').length,'按项目状态及最近评审统计'],
    ['审核阻断',latestReports.length?latestReports.filter(r=>r.result?.status==='vetoed').length:'待核验','按最近评审的否决结果统计'],
    ['下一场演出',upcoming?upcoming.name+' · '+upcoming.schedule.slice(0,10):'待确认','按项目登记日期排序'],
  ]
  return <>
    {showSummary && <><ProjectSteps current={0}/>
      <section className="pen-project-metrics" aria-label="项目运营统计">{metrics.map(([label,value,hint])=>
        <div className="pen-glass" key={label}><span>{label}</span><strong>{loading?'正在加载…':error?'—':value}</strong><small>{hint}</small></div>)}</section></>}
    <section className="pen-glass pen-operations">
      <div className="panel-heading"><div><h3>全部项目</h3><p className="pen-muted">按阶段、项目类型或城市筛选</p></div></div>
      <div className="pen-operation-filters">{[['stage','阶段',stages],['type','项目类型',types],['city','城市',{}]].map(([key,label,labels])=>
        <label key={key}>{label}<select value={filter[key]} onChange={e=>{setFilter({...filter,[key]:e.target.value});setPage(1)}}><option value="">全部</option>
          {options(key).map(value=><option key={value} value={value}>{labels[value]||value}</option>)}</select></label>)}</div>
      {loading || error || !filtered.length ? <p className="pen-empty">{loading?'正在加载…':error?<button className="button button-secondary" onClick={onRetry}>加载失败，请重试</button>:'暂无记录'}</p> :
        <div className="pen-table-scroll"><table className="pen-operation-table"><thead><tr>{['项目','类型','城市','当前版本','阶段','操作'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{filtered.slice((current-1)*PAGE_SIZE,current*PAGE_SIZE).map(p=><tr key={p.id}>
            <th scope="row">{p.name}</th><td>{types[p.type]||p.type||'待确认'}</td><td>{p.city||'待确认'}</td>
            <td>{p.version_no?'V'+String(p.version_no).padStart(2,'0'):'暂无记录'}</td><td>{stages[p.stage]||'待确认'}</td>
            <td><div className="pen-operation-actions"><Link className="button button-secondary" to="/workbench/B12" onClick={()=>onChoose(p.id)}>查看</Link>
              <Link className="button button-secondary" to="/workbench/B03" onClick={()=>onChoose(p.id)}>计算盈亏</Link></div></td>
          </tr>)}</tbody></table></div>}
      {!loading && !error && <div className="pen-list-footer"><span>共 {filtered.length} 个项目 · 第 {current} 页</span><button className="button button-secondary" disabled={current===1} onClick={()=>setPage(current-1)}>上一页</button><button className="button button-secondary" disabled={current===totalPages} onClick={()=>setPage(current+1)}>下一页</button></div>}
    </section>
  </>
}
