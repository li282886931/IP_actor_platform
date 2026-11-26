import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { changeSurveyState, copySurvey, createSurvey, getSurvey, listSurveys, publishSurvey, saveSurvey } from '../surveyApi'
import QuestionEditor from '../components/surveys/QuestionEditor'
import QuestionRenderer from '../components/surveys/QuestionRenderer'
import SurveyResults from '../components/surveys/SurveyResults'
import SurveyShare from '../components/surveys/SurveyShare'
import { emptyConfig, errorMessage, formatTime, fromBeijingInput, normalizeConfig, responseData, toBeijingInput, validateConfig } from '../components/surveys/surveyModel'
import '../survey.css'

const stateNames = { draft: '草稿', published: '已发布', paused: '暂停', closed: '已结束', archived: '已归档' }
export default function SurveyManagement() {
  const params = useParams()
  const id = params.id ?? (params['*'] || undefined)
  const navigate = useNavigate()
  const [list, setList] = useState(null)
  const [survey, setSurvey] = useState(null)
  const [config, setConfig] = useState(null)
  const [tab, setTab] = useState('editor')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dirty, setDirty] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [previewAnswers, setPreviewAnswers] = useState({})
  const [previewSize, setPreviewSize] = useState('desktop')
  const [refresh, setRefresh] = useState(0)
  const sequence = useRef(0)
  const mutationLock = useRef(false)
  useEffect(() => {
    const request = ++sequence.current
    setLoading(true)
    setSurvey(null)
    setConfig(null)
    setError('')
    setNotice('')
    setDirty(false)
    setConfirm(null)
    setTab('editor')
    Promise.all([listSurveys(), id && id !== 'new' ? getSurvey(id) : Promise.resolve(null)])
      .then(([response, detail]) => {
        if (request !== sequence.current) return
        const data = responseData(response)
        if (!Array.isArray(data.items)) throw new Error('问卷列表返回格式异常。')
        setList(data)
        if (detail) {
          const value = responseData(detail)
          setSurvey(value)
          setConfig(value.draft_config)
        } else if (id === 'new') setConfig(emptyConfig())
      }).catch(err => { if (request === sequence.current) setError(errorMessage(err)) })
      .finally(() => { if (request === sequence.current) setLoading(false) })
    return () => { sequence.current += 1 }
  }, [id, refresh])
  useEffect(() => {
    if (!dirty) return
    const prevent = event => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', prevent)
    return () => window.removeEventListener('beforeunload', prevent)
  }, [dirty])
  const update = patch => { setConfig(current => ({ ...current, ...patch })); setDirty(true); setNotice(''); setConfirm(null) }
  const act = async action => {
    if (mutationLock.current) return
    if (action === 'publish') {
      const errors = validateConfig(config, list?.sms_configured)
      if (errors.length) { setError(errors.join(' ')); return }
      setError('')
      setConfirm('publish')
      return
    }
    mutationLock.current = true
    setBusy(true)
    setError('')
    setNotice('')
    const request = sequence.current
    try {
      let result
      if (action === 'save' || action === 'confirm-publish') {
        const body = normalizeConfig(config)
        result = responseData(survey ? await saveSurvey(survey.id, { revision: survey.revision, config: body }) : await createSurvey(body))
        if (request === sequence.current) {
          setSurvey(result)
          setConfig(result.draft_config)
          setDirty(false)
        }
        if (action === 'confirm-publish') result = responseData(await publishSurvey(result.id, { revision: result.revision }))
      } else if (action === 'copy') {
        result = responseData(await copySurvey(survey.id))
        if (request === sequence.current) navigate(`/operations/surveys/${result.id}`)
        return
      } else {
        result = responseData(await changeSurveyState(survey.id, { revision: survey.revision, action }))
      }
      if (request !== sequence.current) return
      setSurvey(result)
      // A state transition must not overwrite an unsaved question draft.
      if (action === 'save' || action === 'confirm-publish') { setConfig(result.draft_config); setDirty(false) }
      setConfirm(null)
      setNotice(action === 'confirm-publish' ? '新版本已发布。' : action === 'save' ? '草稿已保存。' : '收集状态已更新。')
      if (!survey) navigate(`/operations/surveys/${result.id}`)
    } catch (err) { if (request === sequence.current) setError(errorMessage(err, '操作失败，编辑内容已保留，请重试。')) }
    finally { mutationLock.current = false; setBusy(false) }
  }
  const editable = !['closed', 'archived'].includes(survey?.status)
  const back = () => {
    if (dirty) setConfirm('leave')
    else navigate('/operations/surveys')
  }
  return <main className="survey-workbench">
    <header className="survey-toolbar survey-page-header"><div><h1>问卷管理</h1>
      <p className="survey-muted">配置、发布与回收真实反馈。公开填写无需平台账号。</p></div>
      <div className="survey-actions">{id ? <button type="button" disabled={busy} onClick={back}>返回问卷列表</button>
        : <button className="survey-primary" type="button" onClick={() => navigate('/operations/surveys/new')}>新建问卷</button>}</div>
    </header>
    {error && <div className="survey-error" role="alert">{error}
      <button type="button" disabled={busy} onClick={() => dirty ? setConfirm('reload') : setRefresh(value => value + 1)}>重新加载</button>
    </div>}
    {notice && <p className="survey-notice" role="status">{notice}</p>}
    {loading ? <p role="status" className="survey-empty">正在读取问卷…</p> : !id ? <>
      {list && <p className="survey-muted">共 {list.total} 份问卷 · 短信服务{list.sms_configured ? '已配置' : '未配置'}</p>}
      {list && !list.items.length && <p className="survey-empty">暂无问卷。新建问卷，配置题目后发布。</p>}
      {!!list?.items.length && <div className="survey-table-wrap"><table><caption className="survey-sr-only">我的问卷</caption>
        <thead><tr><th>问卷</th><th>状态</th><th>有效答卷</th><th>更新时间（北京时间）</th><th>操作</th></tr></thead>
        <tbody>{list.items.map(row => <tr key={row.id}><th scope="row">{row.draft_config?.title || row.title || '未命名问卷'}</th>
          <td><span className="survey-state">{stateNames[row.status] || row.status}</span></td><td>{row.valid_count} 份</td>
          <td>{formatTime(row.updated_at)}</td><td><button type="button" aria-label={`编辑 · ${row.draft_config?.title || row.title || '未命名问卷'}`}
            onClick={() => navigate(`/operations/surveys/${row.id}`)}>编辑</button></td>
        </tr>)}</tbody></table></div>}
    </> : config && <>
      <div className="survey-toolbar survey-statusbar"><p>{stateNames[survey?.status] || '新草稿'} · {survey?.published_version ? `已发布版本 ${survey.published_version}` : '尚未发布'}
        {dirty && <span className="survey-dirty"> · 有未保存更改</span>}</p>
        <div className="survey-actions">
          {editable && <><button type="button" disabled={busy} onClick={() => act('save')}>保存草稿</button>
            <button className="survey-primary" type="button" disabled={busy} onClick={() => act('publish')}>发布版本</button></>}
          {survey && <button type="button" disabled={busy} onClick={() => act('copy')}>复制为新问卷</button>}
          {survey?.status === 'published' && <button disabled={busy} onClick={() => act('pause')}>暂停收集</button>}
          {survey?.status === 'paused' && <button disabled={busy} onClick={() => act('resume')}>恢复收集</button>}
          {['published', 'paused'].includes(survey?.status) && <button disabled={busy} onClick={() => setConfirm('close')}>结束收集</button>}
          {['draft', 'closed'].includes(survey?.status) && <button disabled={busy} onClick={() => setConfirm('archive')}>归档</button>}
        </div>
      </div>
      {busy && <p role="status" className="survey-muted">正在保存操作，请稍候…</p>}
      {confirm && <section className="survey-confirm" aria-label="操作确认">
        <p>{confirm === 'publish' ? '确认发布当前配置？将保存草稿并创建新版本，手机号方式与总次数首次发布后固定。'
          : confirm === 'close' ? '结束后不能恢复收集。已保存答卷仍可查看与导出。'
          : confirm === 'archive' ? '归档后公开页面停止填写，管理者仍可查阅答卷。'
          : '有未保存更改，继续将放弃当前编辑。'}</p>
        <div className="survey-actions"><button className="survey-primary" disabled={busy} onClick={() => {
          if (confirm === 'leave') navigate('/operations/surveys')
          else if (confirm === 'reload') setRefresh(value => value + 1)
          else act(confirm === 'publish' ? 'confirm-publish' : confirm)
        }}>{confirm === 'publish' ? '确认发布' : '确认继续'}</button><button disabled={busy} onClick={() => setConfirm(null)}>取消</button></div>
      </section>}
      <nav className="survey-tabs" aria-label="问卷视图">{[['editor', '配置'], ['preview', '预览'], ['results', '答卷与统计'], ['share', '链接与二维码']].map(([key, label]) =>
        <button key={key} type="button" aria-pressed={tab === key} disabled={key === 'results' && !survey}
          onClick={() => { setTab(key); if (key === 'preview') setPreviewAnswers({}) }}>{label}</button>)}</nav>
      {tab === 'editor' && <>
        <section className="survey-metadata"><h2>基本信息与收集规则</h2>
          <fieldset disabled={busy || !editable} className="survey-fieldset survey-grid">
            <label>问卷标题<input value={config.title} maxLength={200} onChange={event => update({ title: event.target.value })} /></label>
            <label>关联项目编号（可选）<input type="number" min={1} value={config.project_id ?? ''} onChange={event => update({ project_id: event.target.value ? Number(event.target.value) : null })} /></label>
            <label>问卷说明<textarea rows={3} maxLength={5000} value={config.description} onChange={event => update({ description: event.target.value })} /></label>
            <label>结束语<textarea rows={3} maxLength={2000} value={config.end_message} onChange={event => update({ end_message: event.target.value })} /></label>
            <label>收集开始时间（北京时间）<input type="datetime-local" value={toBeijingInput(config.start_at)} onChange={event => update({ start_at: fromBeijingInput(event.target.value) })} /></label>
            <label>收集结束时间（北京时间）<input type="datetime-local" value={toBeijingInput(config.end_at)} onChange={event => update({ end_at: fromBeijingInput(event.target.value) })} /></label>
            <label>身份方式<select disabled={!!survey?.published_version} value={config.phone_mode} onChange={event => update({ phone_mode: event.target.value })}>
              <option value="sms">短信验证</option><option value="self">自行填写手机号（未验证）</option>
            </select></label>
            <label>每手机号总次数<input disabled={!!survey?.published_version} type="number" min={1} max={100} step={1} value={config.phone_limit} onChange={event => update({ phone_limit: Number(event.target.value) })} /></label>
          </fieldset>
          <p className="survey-muted">次数范围：同一问卷、同一手机号、所有版本生命周期累计。发布后身份方式与总次数固定；修改规则需复制新问卷。</p>
          {config.phone_mode === 'self' && <p className="survey-muted">自行填写无法确认号码归属，答卷永久标记“手机号未验证”。</p>}
          {config.phone_mode === 'sms' && !list.sms_configured && <p className="survey-muted">短信服务未配置，短信模式不能发布，不会自动降级。</p>}
        </section>
        <QuestionEditor questions={config.questions} disabled={busy || !editable} onChange={questions => update({ questions })} />
      </>}
      {tab === 'preview' && <section className={`survey-preview survey-preview-${previewSize}`}>
        <div className="survey-toolbar"><h2>问卷预览</h2><label>预览宽度<select value={previewSize} onChange={event => setPreviewSize(event.target.value)}>
          <option value="desktop">桌面</option><option value="tablet">平板</option><option value="mobile">手机</option>
        </select></label></div>
        <p className="survey-muted">预览不会提交答卷或消耗次数。</p>
        <div className="survey-preview-content"><h2>{config.title || '未填写标题'}</h2><p className="survey-copy">{config.description}</p>
          <QuestionRenderer questions={config.questions} answers={previewAnswers} onChange={(questionId, answer) => setPreviewAnswers(current => ({ ...current, [questionId]: answer }))} />
          <p className="survey-muted">身份方式：{config.phone_mode === 'sms' ? '短信验证' : '自行填写（未验证）'} · 每手机号累计 {config.phone_limit} 次</p>
        </div>
      </section>}
      {tab === 'results' && survey && <SurveyResults survey={survey} />}
      {tab === 'share' && <SurveyShare survey={survey || {}} baseUrl={list?.public_base_url} />}
    </>}
  </main>
}
