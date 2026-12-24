import { useState } from 'react'
import { Link } from 'react-router-dom'
import { payloadFor, statusText, targets, useCollaboration } from '../pages/collaborationSupport'
import { ProjectSteps } from './ProjectOperations'

const gapNames = ['城市', '场馆', '预算', '档期']
const ticketSteps = [['B30', '准备'], ['B31', '配额'], ['B32', '发布'], ['B33', '销售']]
const nextSteps = [['B27a', '预算与资金'], ['B26', '版权'], ['B28', '报批与安全'], ['B34', '官方购票与候补'], ['B35', '订单同步与退改']]

function GapResults({ tasks }) {
  return <section className="pen-glass pen-gap-results">
    <h3>结果、证据与下一步处理</h3>
    {tasks.length ? <ul>{tasks.map(task => <li key={task.id}><strong>{task.title}</strong> · {statusText[task.status] || '状态待确认'}</li>)}</ul> :
      <p>暂无与本人相关的项目执行任务。</p>}
    <div className="pen-overview-links">{nextSteps.map(([code, label]) => <Link key={code} className="button button-secondary" to={'/workbench/'+code}>{label}</Link>)}</div>
  </section>
}

function GapHeading({ selector }) {
  return <div className="panel-heading"><h3>所需资料 · 点选优先，缺项可存草稿</h3><div className="pen-gap-context">{selector}</div></div>
}

function GapTaskForm({ projectId, userId, selector }) {
  const { data, error, setError, busy, mutate, reload } = useCollaboration()
  const [values, setValues] = useState({ gaps: [], recipient: '', due_date: '', instructions: '', evidence_ids: '' })
  const [saved, setSaved] = useState(false)
  const project = data?.projects.find(p => p.id === projectId)
  const members = data?.members.filter(m => m.id !== userId && targets.task.includes(m.group_code)) || []
  const tasks = data?.items.filter(t => t.project_id === projectId && t.kind === 'task') || []
  const change = (key, value) => {
    setValues(old => ({ ...old, [key]: value }))
    setSaved(false)
  }
  async function submit(e) {
    e.preventDefault()
    setSaved(false)
    if (!project || !values.gaps.length || !members.some(m => String(m.id) === values.recipient)) return
    try {
      const payload = payloadFor('task', values)
      payload.instructions = '需补齐：' + values.gaps.join('、') + '。' + (payload.instructions?.trim() || '')
      const title = '补齐落地条件：' + values.gaps.join('、')
      if (await mutate('items', { kind: 'task', title, project_id: project.id, recipient_id: Number(values.recipient), payload,
        ...(project.current_version_id ? { version_id: project.current_version_id } : {}) })) {
        setSaved(true)
        setValues({ gaps: [], recipient: '', due_date: '', instructions: '', evidence_ids: '' })
      }
    } catch (e) { setError(e.message) }
  }
  return <>
    <section className="pen-glass pen-gap-form">
      <GapHeading selector={selector}/>
      {error && <p role="alert">{error} <button type="button" className="button button-secondary" onClick={() => reload()}>重试协作资料</button></p>}
      {!data ? !error && <p role="status">正在加载协作资料…</p> : !project ? <p>当前项目暂无协作权限。</p> :
        <form onSubmit={submit}>
          <fieldset disabled={busy}>
            <legend>落地条件</legend>
            <div className="pen-gap-options">{gapNames.map(name => <label key={name}><input type="checkbox"
              checked={values.gaps.includes(name)} onChange={e => change('gaps', e.target.checked ? [...values.gaps, name] : values.gaps.filter(x => x !== name))}/>{name}</label>)}</div>
            <div className="pen-gap-fields">
              <label>负责人<select required value={values.recipient} onChange={e => change('recipient', e.target.value)}>
                <option value="">{members.length ? '请选择负责人' : '暂无可选成员'}</option>{members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select></label>
              <label>截止日期<input type="date" value={values.due_date} onChange={e => change('due_date', e.target.value)}/></label>
              <label>补件说明<input maxLength={4000} value={values.instructions} onChange={e => change('instructions', e.target.value)}/></label>
              <label>已有证明材料编号<input value={values.evidence_ids} onChange={e => change('evidence_ids', e.target.value)} placeholder="多个编号用逗号分隔"/></label>
            </div>
            <button className="button button-primary" disabled={!values.gaps.length || !values.recipient}>保存草稿</button>
          </fieldset>
        </form>}
      {saved && <p role="status">执行任务草稿已保存，尚未发送。<Link to="/collaboration">前往确认分派</Link></p>}
    </section>
    {data && <GapResults tasks={tasks}/>}
  </>
}

export default function ProjectGaps({ project, projectSelector, currentUser }) {
  return <>
    <ProjectSteps current={0}/>
    <nav className="pen-gap-nav" aria-label="票务核心页入口">{ticketSteps.map(([code,label])=><Link key={code} to={'/workbench/'+code}>{label}</Link>)}</nav>
    {project ? <GapTaskForm key={project.id} projectId={project.id} userId={currentUser?.id} selector={projectSelector}/> : <>
      <section className="pen-glass pen-gap-form"><GapHeading selector={projectSelector}/><p>请先选择有权限的项目。</p></section>
      <GapResults tasks={[]}/>
    </>}
    <section className="pen-glass pen-gap-note">
      <h3>资料待核验</h3><p>平台接入任务与本场材料缺项分别处理；勾选不能替代凭证核验。</p>
      <Link to="/workbench/B21">返回八步推进</Link>
    </section>
  </>
}
