import { useEffect, useState } from 'react'
import { getCalendarProjectData } from '../decisionApi'
import { loadErrorMessage } from '../utils/loadErrorMessage'

const monitoringSources = new Set([
  'amap', 'baidu_search', 'volcengine_search', 'douyin_bing_search', 'weibo_topic_search', 'damai',
])
const connectionStatus = {
  active: '已启用', configured: '已登记', pending: '待启用', disabled: '已停用',
  inactive: '未启用', revoked: '已撤销', error: '连接异常',
}

function recordLink(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}

export default function CalendarProjectData({ projectId }) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    getCalendarProjectData(projectId, controller.signal).then(({ data: { data } }) => {
      if (data.project_id !== projectId || !Array.isArray(data.sources)) throw new Error('Invalid project data')
      if (!controller.signal.aborted) setState({ status: 'ready', data })
    }).catch(error => {
      if (!controller.signal.aborted) setState({ status: 'error', message: loadErrorMessage(error, '项目资料') })
    })
    return () => controller.abort()
  }, [projectId, attempt])

  if (state.status === 'loading') return <p className="role-muted" role="status">正在加载当前项目的接入资料…</p>
  if (state.status === 'error') return <p className="inline-message error" role="alert">{state.message}{' '}
    <button type="button" className="button button-secondary" onClick={() => {
      setState({ status: 'loading' })
      setAttempt(n => n + 1)
    }}>重试</button></p>

  const { sources, excluded_sources: excluded = [], record_count, verified_count, pending_count } = state.data
  const connections = excluded.filter(item => monitoringSources.has(item.kind))
  return <div className="decision-source-monitor">
    <h4>项目已接入资料</h4>
    {sources.length === 0 ? <p className="role-muted">暂无记录</p> : <>
      <p>共 {record_count} 条 · 已核验 {verified_count} 条 · 待核验 {pending_count} 条</p>
      <div className="decision-source-records">{sources.map(source => (
        <details key={source.source_id}>
          <summary><strong>{source.source_name}</strong><span>{source.record_count} 条 · 已核验 {source.verified_count} · 待核验 {source.pending_count}</span></summary>
          {(source.excerpts || []).map(record => {
            const link = recordLink(record.source_uri)
            const verified = record.status === 'verified' && record.asset_status === 'verified'
            return <article key={record.record_id} className="decision-source-excerpt">
              <p>{record.content}{record.truncated ? '（摘要已截断）' : ''}</p>
              <small>{verified ? '已核验' : '待核验'} · {record.published_at || record.captured_at || '日期待确认'}</small>
              {record.matched_keywords?.length > 0 && <small> · 命中关键词：{record.matched_keywords.join('、')}</small>}
              {link && <> · <a href={link} target="_blank" rel="noreferrer">查看来源</a></>}
            </article>
          })}
          {source.omitted_excerpt_count > 0 && <p className="role-muted">另有 {source.omitted_excerpt_count} 条计入汇总。</p>}
        </details>
      ))}</div>
    </>}
    {connections.length > 0 && <>
      <h4>已登记但暂无项目资料的来源</h4>
      <dl className="decision-source-connections">{connections.map(item => <div key={item.source_id}>
        <dt>{item.source_name}</dt><dd>{Object.hasOwn(connectionStatus, item.source_status) ? connectionStatus[item.source_status] : '状态待确认'} · 暂无当前项目可用记录</dd>
      </div>)}</dl>
    </>}
    <p className="role-muted">来源已启用不代表已取得本项目数据；未经核验的资料不能代替正式批文、票务实绩或财务参数。</p>
  </div>
}
