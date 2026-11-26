import { useEffect, useRef, useState } from 'react'
import { exportSurvey, getSurveyStats, invalidateSurveySubmission, listSurveySubmissions } from '../../surveyApi'
import { errorMessage, formatTime, fromBeijingInput, responseData } from './surveyModel'

function answerText(question, answer) {
  if (answer == null || answer === '') return '未作答'
  if (Array.isArray(answer)) return answer.map(value => answerText(question, value)).join('、')
  if (['single', 'multiple'].includes(question?.type)) return question.options?.find(o => o.id === answer)?.label || String(answer)
  return typeof answer === 'object' ? '答案格式异常' : String(answer)
}

export default function SurveyResults({ survey }) {
  const initial = { version: survey.published_version ? String(survey.published_version) : '', status: 'valid', start_at: '', end_at: '' }
  const [filters, setFilters] = useState(initial)
  const [applied, setApplied] = useState(initial)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [invalidating, setInvalidating] = useState(null)
  const [reason, setReason] = useState('')
  const [refresh, setRefresh] = useState(0)
  const sequence = useRef(0)
  const mutationLock = useRef(false)
  const params = scope => ({
    ...(scope.version ? { version: Number(scope.version) } : {}), status: scope.status,
    ...(scope.start_at ? { start_at: fromBeijingInput(scope.start_at) } : {}),
    ...(scope.end_at ? { end_at: fromBeijingInput(scope.end_at) } : {}),
  })
  useEffect(() => {
    const request = ++sequence.current
    setLoading(true)
    setData(null)
    setError('')
    Promise.all([listSurveySubmissions(survey.id, params(applied)), getSurveyStats(survey.id, params(applied))])
      .then(([responses, stats]) => {
        if (request !== sequence.current) return
        const submissions = responseData(responses)
        const summary = responseData(stats)
        if (!Array.isArray(submissions.items) || !Array.isArray(summary.questions)) throw new Error('答卷响应格式异常。')
        setData({ submissions, stats: summary })
      }).catch(err => { if (request === sequence.current) setError(errorMessage(err)) })
      .finally(() => { if (request === sequence.current) setLoading(false) })
    return () => { sequence.current += 1 }
  }, [survey.id, applied, refresh])
  const download = async format => {
    if (mutationLock.current) return
    mutationLock.current = true
    setBusy(true)
    setError('')
    try {
      const response = await exportSurvey(survey.id, { ...params(applied), format })
      const url = URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = `survey-${survey.id}.${format}`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      if (err.response?.data instanceof Blob) {
        try { setError(errorMessage({ response: { data: JSON.parse(await err.response.data.text()) } })) }
        catch { setError('导出失败，请重试。') }
      } else setError(errorMessage(err, '导出失败，请重试。'))
    } finally { mutationLock.current = false; setBusy(false) }
  }
  const invalidate = async event => {
    event.preventDefault()
    if (mutationLock.current || !reason.trim()) return
    mutationLock.current = true
    setBusy(true)
    setError('')
    try {
      await invalidateSurveySubmission(survey.id, invalidating, { status: 'invalid', reason: reason.trim() })
      setInvalidating(null)
      setReason('')
      setRefresh(value => value + 1)
    } catch (err) { setError(errorMessage(err)) }
    finally { mutationLock.current = false; setBusy(false) }
  }
  return <section className="survey-results" aria-label="答卷与统计">
    <h2>答卷与统计</h2>
    <p className="survey-muted">手机号脱敏展示。无效答卷不计入有效统计，不返还提交次数；参与手机号数与答卷数分别统计。</p>
    <form className="survey-result-filters" onSubmit={event => {
      event.preventDefault()
      if (filters.start_at && filters.end_at && filters.start_at > filters.end_at) { setError('提交结束时间不能早于开始时间。'); return }
      setApplied({ ...filters })
    }}>
      <label>题目版本<select value={filters.version} onChange={event => setFilters({ ...filters, version: event.target.value })}>
        {!survey.published_version && <option value="">尚未发布</option>}
        {(survey.versions || []).map(item => <option key={item.version} value={item.version}>版本 {item.version}</option>)}
        {survey.published_version && !survey.versions?.some(item => item.version === survey.published_version)
          && <option value={survey.published_version}>版本 {survey.published_version}</option>}
      </select></label>
      <label>答卷状态<select value={filters.status} onChange={event => setFilters({ ...filters, status: event.target.value })}>
        <option value="valid">有效</option><option value="invalid">无效</option><option value="all">全部</option>
      </select></label>
      <label>提交开始时间（北京时间）<input type="datetime-local" value={filters.start_at} onChange={event => setFilters({ ...filters, start_at: event.target.value })} /></label>
      <label>提交结束时间（北京时间）<input type="datetime-local" value={filters.end_at} onChange={event => setFilters({ ...filters, end_at: event.target.value })} /></label>
      <button type="submit" disabled={busy}>应用筛选</button>
    </form>
    <div className="survey-toolbar"><p className="survey-muted">导出使用已应用筛选，默认脱敏。</p><div className="survey-actions">
      <button type="button" disabled={loading || busy || !data} onClick={() => download('csv')}>导出 CSV</button>
      <button type="button" disabled={loading || busy || !data} onClick={() => download('xlsx')}>导出 Excel</button>
      <button type="button" disabled={loading || busy} onClick={() => setRefresh(value => value + 1)}>刷新结果</button>
    </div></div>
    {error && <p className="survey-error" role="alert">{error}</p>}
    {loading && <p role="status" className="survey-empty">正在读取答卷与统计…</p>}
    {data && <>
      <dl className="survey-summary">
        <div><dt>有效答卷</dt><dd>{data.stats.valid_count} 份</dd></div>
        <div><dt>无效答卷</dt><dd>{data.stats.invalid_count} 份</dd></div>
        <div><dt>参与手机号</dt><dd>{data.stats.participant_count} 个</dd></div>
      </dl>
      {!data.submissions.items.length ? <p className="survey-empty">当前筛选范围暂无答卷。</p>
        : <div className="survey-table-wrap"><table><caption>答卷明细 · 共 {data.submissions.total} 份</caption>
          <thead><tr><th>编号 / 版本</th><th>手机号</th><th>身份</th><th>状态</th><th>提交时间（北京时间）</th><th>操作</th></tr></thead>
          <tbody>{data.submissions.items.map(row => <tr key={row.id}>
            <td>{row.id} / v{row.version}<details><summary>查看回答</summary><dl className="survey-answer-list">{Object.entries(row.answers || {}).map(([id, answer]) => {
              const question = data.stats.questions.find(q => q.id === id && (q.version == null || q.version === row.version))
                || (row.version === survey.published_version ? survey.published_config?.questions.find(q => q.id === id) : null)
              return <div key={id}><dt>{question?.title || `题目 ${id}`}</dt><dd>{answerText(question, answer)}</dd></div>
            })}</dl></details></td>
            <td>{row.masked_phone}</td><td>{row.phone_verified ? '短信已验证' : '手机号未验证'}</td>
            <td>{row.status === 'valid' ? '有效' : '无效'}</td><td>{formatTime(row.submitted_at)}</td>
            <td>{row.status === 'valid' && <button type="button" disabled={busy}
              aria-label={`标为无效 · ${row.id}`} onClick={() => { setInvalidating(row.id); setReason('') }}>标为无效</button>}</td>
          </tr>)}</tbody>
        </table></div>}
      {invalidating != null && <form className="survey-invalidate" onSubmit={invalidate}>
        <h3>将答卷 {invalidating} 标为无效</h3><p className="survey-muted">此操作保留原始答卷与审计记录，不返还次数。</p>
        <label>无效原因<textarea required value={reason} onChange={event => setReason(event.target.value)} maxLength={1000} /></label>
        <div className="survey-actions"><button disabled={busy || !reason.trim()} type="submit">确认标为无效</button>
          <button disabled={busy} type="button" onClick={() => setInvalidating(null)}>取消</button></div>
      </form>}
      <h2>题目统计</h2>
      {!data.stats.questions.length && <p className="survey-empty">暂无题目统计，数据收集后按版本显示。</p>}
      {data.stats.questions.map((q, index) => <section key={`${q.version || applied.version}-${q.id}-${index}`} className="survey-stat-question">
        <h3>{q.title}{q.version != null && <small> · 版本 {q.version}</small>}</h3>
        <p className="survey-muted">已回答 {q.answered_count} 份 · 跳过 {q.skipped_count} 份</p>
        {!!q.options?.length && <div className="survey-distribution">{q.options.map(o => <div key={o.id}>
          <span>{o.label}</span><span>{o.count} 份 · {o.percentage}%</span>
          <meter aria-label={`${o.label}比例`} min={0} max={100} value={o.percentage}>{o.percentage}%</meter>
        </div>)}</div>}
        {q.type === 'multiple' && <p className="survey-muted">多选比例分母为该题作答人数，比例之和可超过 100%。</p>}
        {['number', 'rating'].includes(q.type) && <p>平均值：{q.average == null ? '暂无数据' : q.average}</p>}
        {!!q.values?.length && <details><summary>查看{['short_text', 'long_text'].includes(q.type) ? '文本回答' : '数值分布'}</summary>
          <ul className="survey-values">{q.values.map((value, i) => <li key={i}>{typeof value === 'object'
            ? `${value.value ?? value.text ?? ''}${value.count != null ? ` · ${value.count} 份` : ''}` : String(value)}</li>)}</ul>
        </details>}
      </section>)}
    </>}
  </section>
}
