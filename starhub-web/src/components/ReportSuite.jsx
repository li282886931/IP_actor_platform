import { useEffect, useRef, useState } from 'react'
import { listReportSuites, analyzeReportSuite, retryReportSuite, downloadReportSuite } from '../api'
import './ReportSuite.css'

const errorText = error => error?.response?.status === 403 ? '缺少项目财务报告权限，请联系管理员配置授权。' : '加载失败，请重试'

export default function ReportSuite({ projectId }) {
  const [suites, setSuites] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [message, setMessage] = useState('')
  const lock = useRef(false)
  const alive = useRef(false)
  useEffect(() => {
    let active = true; alive.current = true
    listReportSuites(projectId).then(response => { if (active) { setSuites(response.data.data); setError('') } })
      .catch(e => { if (active) setError(errorText(e)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false; alive.current = false }
  }, [projectId, attempt])

  async function run(action) {
    if (lock.current) return
    lock.current = true; setBusy(true); setError(''); setMessage('')
    try { await action() } catch (e) { if (alive.current) setError(errorText(e)) }
    finally { lock.current = false; if (alive.current) setBusy(false) }
  }
  async function refresh() {
    const response = await listReportSuites(projectId)
    if (alive.current) setSuites(response.data.data)
  }
  async function analyze() {
    const response = await analyzeReportSuite(projectId)
    if (!alive.current) return
    const report = response.data.data.result?.report_suite
    if (report?.status === 'failed' || report?.status === 'unavailable') setMessage(report.message)
    else setMessage('分析已完成，报告已归档；请核验缺项与结论。')
    await refresh()
  }
  async function download(suite, file, preview = false) {
    const response = await downloadReportSuite(projectId, suite.id, file?.key, preview)
    if (!alive.current) return
    const url = URL.createObjectURL(response.data)
    const anchor = document.createElement('a'); anchor.href = url
    anchor.download = file ? file.name + (preview ? '.pdf' : '') : '锐音场-五份报告.zip'
    anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <article className="panel report-suite" aria-busy={busy}>
    <div className="panel-heading"><div><h3>自动分析与报告</h3><p>完成项目分析后生成五份可编辑报告。缺失数据标记待补齐，报告绑定项目版本。</p></div>
      <button className="button button-primary" disabled={busy || loading || error.includes('权限')} onClick={() => run(analyze)}>{busy ? '正在处理…' : '分析并生成五份报告'}</button></div>
    <p className="role-muted">原稿结构重建；PDF为文本预览。优化与执行方案按原稿执行章节派生。</p>
    {loading && <p role="status">正在加载报告…</p>}
    {error && <p role="alert">{error} {!error.includes('权限') && <button className="button button-secondary" disabled={busy} onClick={() => setAttempt(n => n + 1)}>重试加载</button>}</p>}
    {message && <p role="status">{message}</p>}
    {!loading && !error && suites.length === 0 && <p className="role-muted">暂无记录</p>}
    {suites.map(suite => <section key={suite.id} aria-label={`报告版本 ${suite.version_id}`}>
      <div className="panel-heading"><p>版本 {suite.version_id} · {suite.data_status} · {suite.status === 'completed' ? '五份已归档' : '部分生成失败'}</p>
        <button className="button button-secondary" disabled={busy || suite.status !== 'completed'} onClick={() => run(() => download(suite))}>打包下载</button></div>
      <ul>{suite.files.map(file => <li key={file.key}>
        <span>{file.title} {file.status === 'failed' && '· 生成失败'}</span>
        <button className="button button-secondary" disabled={busy || file.status !== 'completed'} onClick={() => run(() => download(suite, file))}>下载{file.key === 'R01' ? ' Excel' : ' Word'}</button>
        {file.preview_status === 'completed' && <button className="button button-secondary" disabled={busy} onClick={() => run(() => download(suite, file, true))}>PDF文本预览</button>}
      </li>)}</ul>
      {(suite.status !== 'completed' || suite.files.some(f => f.preview_status === 'failed')) && <button className="button button-secondary" disabled={busy} onClick={() => run(async () => { await retryReportSuite(projectId, suite.id); await refresh() })}>重试失败报告</button>}
    </section>)}
  </article>
}
