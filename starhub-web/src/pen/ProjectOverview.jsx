import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import API from '../api'
import { getAuthHeaders } from '../httpClient'
import { projectStatus } from '../pages/workspaceSupport'
import { ProjectSteps } from './ProjectOperations'

const taskStates = { pending: '待处理', in_progress: '执行中', rejected: '需补充', submitted: '待验收' }

export default function ProjectOverview({ projects, projectId, onChoose, loading, error }) {
  const [inbox, setInbox] = useState({ status: 'loading', tasks: [] })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setInbox({ status: 'loading', tasks: [] })
    API.get('/workspaces/business', { headers: getAuthHeaders(), signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setInbox({ status: 'success', tasks: data.data?.personal?.tasks || [] })
      }).catch(() => {
        if (!controller.signal.aborted) setInbox({ status: 'error', tasks: [] })
      })
    return () => controller.abort()
  }, [attempt])

  const project = projects.find(p => p.id === projectId) || projects.find(p => !['completed', 'cancelled'].includes(p.status)) || projects[0]
  const missing = project && [['城市', project.city], ['档期', project.schedule], ['场馆', project.venue]].filter(([, value]) => !value).map(([label]) => label)
  const tasks = inbox.tasks.filter(task => Object.hasOwn(taskStates, task.status))
  return <>
    <ProjectSteps />
    <div className="pen-overview-grid">
      <section className="pen-glass pen-overview-next" aria-label="下一步项目">
        <span>{project ? '当前项目 / ' + projectStatus(project.status) : '下一步项目'}</span>
        <h3>{loading ? '正在加载…' : error ? '项目加载失败' : project?.name || '暂无项目'}</h3>
        {project && <p>{missing.length ? missing.join('、') + '尚待确认。' : [project.city, project.schedule, project.venue].join(' · ')}</p>}
        <div className="pen-overview-callout"><h4>本次下一步</h4>
          <p>{project ? '核对项目资料与来源，确认后再推进下一步。' : '有演出意向时，可先新建项目。'}</p>
        </div>
        <div className="pen-overview-links">
          {project && <Link className="button button-primary" to="/workbench/B12" onClick={() => onChoose(project.id)}>继续项目</Link>}
          <Link className="button button-secondary" to="/workbench/B02">新建项目</Link>
        </div>
      </section>
      <section className="pen-glass pen-overview-tasks">
        <h3>待我处理</h3>
        {inbox.status === 'loading' ? <p role="status">正在加载…</p> : inbox.status === 'error' ?
          <div role="alert">待办加载失败 <button className="button button-secondary" onClick={() => setAttempt(n => n + 1)}>重试待办</button></div> :
          tasks.length ? <ul>{tasks.slice(0, 3).map(task => <li key={task.id}>
            <Link to={task.collaboration_item_id ? '/collaboration' : '/operations/tasks'}>
              <strong>{task.title}</strong><small>{task.project_name && task.project_name + ' / '}{taskStates[task.status]}</small>
            </Link>
          </li>)}</ul> : <p>暂无待办</p>}
        {tasks.length > 3 && <Link to="/operations/tasks">查看全部待办</Link>}
      </section>
    </div>
  </>
}
