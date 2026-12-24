import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import {
  createAssumption,
  createEvidence,
  createExternalDataJob,
  createFact,
  createGate,
  createRisk,
  generateFeasibilityReport,
  downloadReportFile,
  generateReferenceDecisionReport,
  getProject,
  listAssumptions,
  listEvidences,
  listExternalDataJobs,
  listFacts,
  listGates,
  listProjectVersions,
  listRisks,
  listTasks,
  searchCases,
  shareReport,
  submitTask,
  verifyFact,
} from '../api'
import { zhaoYazhiMarketDossier } from '../data/marketDossier'
import { ProgressRing, ScenarioBarChart } from '../components/Charts'
import ProjectFinance from '../components/ProjectFinance'
import DecisionReview from '../components/DecisionReview'
import LiveAnalysis from '../components/LiveAnalysis'
import ReportSuite from '../components/ReportSuite'

const emptyFactForm = { title: '', content: '', source: '' }
const emptyEvidenceForm = { name: '', file_url: '', source: '', evidence_type: 'document' }
const emptyAssumptionForm = { title: '', content: '', confidence: 70 }
const emptyGateForm = { name: '', required_evidence: '', owner_group: 'Organizer' }
const emptyRiskForm = { title: '', mitigation: '', level: 'medium' }
const emptyMarketFactForm = { title: '', content: '', source: '' }

function formatNumber(value) {
  return new Intl.NumberFormat('zh-CN').format(value || 0)
}

function statusLabel(value) {
  const labels = {
    active: '有效',
    calculated: '已测算',
    draft: '草稿',
    high: '高',
    low: '低',
    medium: '中',
    open: '开放',
    pending: '待处理',
    pending_input: '待补齐参数',
    rejected: '已驳回',
    submitted: '已提交',
    verified: '已核验',
  }
  return labels[value] || value || '未设置'
}

function DataList({ emptyText, items, renderItem }) {
  if (!items.length) {
    return <div className="state-panel compact">{emptyText}</div>
  }
  return <div className="summary-list">{items.map(renderItem)}</div>
}

export default function ProjectDetail() {
  const { id } = useParams()
  const projectId = Number(id)
  const [project, setProject] = useState(null)
  const [versions, setVersions] = useState([])
  const [facts, setFacts] = useState([])
  const [evidences, setEvidences] = useState([])
  const [assumptions, setAssumptions] = useState([])
  const [gates, setGates] = useState([])
  const [risks, setRisks] = useState([])
  const [tasks, setTasks] = useState([])
  const [externalJobs, setExternalJobs] = useState([])
  const [cases, setCases] = useState([])
  const [status, setStatus] = useState('loading')
  const [message, setMessage] = useState('')

  async function downloadGeneratedReport(event, report) {
    event.preventDefault()
    try {
      const response = await downloadReportFile(report.evidence.id)
      const url = URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = report.file_name || '报告.docx'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setMessage('报告下载失败，请检查项目权限后重试。')
    }
  }
  const [shareUrl, setShareUrl] = useState('')
  const [feasibilityReport, setFeasibilityReport] = useState(null)
  const [referenceDecisionReport, setReferenceDecisionReport] = useState(null)
  const [taskResultById, setTaskResultById] = useState({})
  const [caseKeyword, setCaseKeyword] = useState('')
  const [factForm, setFactForm] = useState(emptyFactForm)
  const [evidenceForm, setEvidenceForm] = useState(emptyEvidenceForm)
  const [assumptionForm, setAssumptionForm] = useState(emptyAssumptionForm)
  const [gateForm, setGateForm] = useState(emptyGateForm)
  const [riskForm, setRiskForm] = useState(emptyRiskForm)
  const [marketFactForm, setMarketFactForm] = useState(emptyMarketFactForm)
  const [reportBusy, setReportBusy] = useState(false)

  useEffect(() => {
    let active = true
    setStatus('loading')
    setMessage('')

    Promise.all([
      getProject(projectId),
      listProjectVersions(projectId),
      listFacts(projectId),
      listEvidences(projectId),
      listAssumptions(projectId),
      listGates(projectId),
      listRisks(projectId),
      listTasks(projectId),
      listExternalDataJobs(projectId),
    ])
      .then(([projectResponse, versionsResponse, factsResponse, evidencesResponse, assumptionsResponse, gatesResponse, risksResponse, tasksResponse, externalJobsResponse]) => {
        if (!active) return
        setProject(projectResponse.data.data)
        setVersions(versionsResponse.data.data || [])
        setFacts(factsResponse.data.data || [])
        setEvidences(evidencesResponse.data.data || [])
        setAssumptions(assumptionsResponse.data.data || [])
        setGates(gatesResponse.data.data || [])
        setRisks(risksResponse.data.data || [])
        setTasks(tasksResponse.data.data || [])
        setExternalJobs(externalJobsResponse.data.data || [])
        setStatus('success')
      })
      .catch(() => {
        if (active) setStatus('error')
      })

    return () => {
      active = false
    }
  }, [projectId])

  const finance = project?.current_version?.finance_result
  const neutral = finance?.scenarios?.neutral
  const metrics = useMemo(() => [
    { label: '当前版本', value: project?.current_version?.version_no ? `V${project.current_version.version_no}` : '-', delta: statusLabel(project?.current_version?.status) },
    { label: '中性利润', value: neutral ? `¥${formatNumber(neutral.profit)}` : '-', delta: neutral ? `收入 ¥${formatNumber(neutral.total_revenue ?? neutral.revenue)}` : '等待测算' },
    { label: '保本人数', value: finance?.breakeven_attendance != null ? formatNumber(finance.breakeven_attendance) : '-', delta: finance?.total_cost != null ? `总成本 ¥${formatNumber(finance.total_cost)}` : '成本待补齐' },
    { label: '开放风险', value: String(risks.filter((risk) => risk.status === 'open').length), delta: `${gates.length} 个关卡待跟进`, tone: risks.some((risk) => risk.level === 'high') ? 'danger' : undefined },
  ], [finance, gates.length, neutral, project, risks])

  const doneTasks = tasks.filter((task) => task.status === 'submitted' || task.status === 'completed').length
  const taskCompletion = tasks.length ? (doneTasks / tasks.length) * 100 : 0
  const scenarioChartItems = [
    { label: '保守', value: finance?.scenarios?.conservative?.profit },
    { label: '中性', value: finance?.scenarios?.neutral?.profit },
    { label: '乐观', value: finance?.scenarios?.optimistic?.profit },
  ].filter((item) => typeof item.value === 'number')
  const hasScenarioChart = scenarioChartItems.length > 0

  const setField = (setter, field, value) => setter((current) => ({ ...current, [field]: value }))

  const handleCreateFact = async (event) => {
    event.preventDefault()
    if (!factForm.title.trim()) return
    const payload = {
      project_id: projectId,
      title: factForm.title.trim(),
      content: factForm.content.trim(),
      source: factForm.source.trim(),
    }
    const response = await createFact(payload)
    setFacts((current) => [response.data.data, ...current])
    setFactForm(emptyFactForm)
  }

  const handleVerifyFact = async (fact) => {
    const response = await verifyFact(fact.id, { status: 'verified', comment: 'Web 端核验通过' })
    setFacts((current) => current.map((item) => (item.id === fact.id ? response.data.data : item)))
  }

  const handleCreateEvidence = async (event) => {
    event.preventDefault()
    if (!evidenceForm.name.trim() || !evidenceForm.file_url.trim()) return
    const response = await createEvidence({
      project_id: projectId,
      name: evidenceForm.name.trim(),
      file_url: evidenceForm.file_url.trim(),
      evidence_type: evidenceForm.evidence_type,
      source: evidenceForm.source.trim(),
    })
    setEvidences((current) => [response.data.data, ...current])
    setEvidenceForm(emptyEvidenceForm)
  }

  const handleCreateMarketFact = async (event) => {
    event.preventDefault()
    if (!marketFactForm.title.trim() || !marketFactForm.content.trim()) return
    const response = await createFact({
      project_id: projectId,
      title: marketFactForm.title.trim(),
      content: marketFactForm.content.trim(),
      source: marketFactForm.source.trim(),
    })
    setFacts((current) => [response.data.data, ...current])
    setMarketFactForm(emptyMarketFactForm)
  }

  const handleScheduleCapture = async (row) => {
    const response = await createExternalDataJob({
      project_id: projectId,
      ...row.capturePlan,
      parameters: {
        dossier_row_id: row.id,
        system_target: row.systemTarget,
        requires_human_verification: true,
      },
    })
    setExternalJobs((current) => [response.data.data, ...current])
  }

  const handleCreateAssumption = async (event) => {
    event.preventDefault()
    if (!assumptionForm.title.trim()) return
    const response = await createAssumption({
      project_id: projectId,
      title: assumptionForm.title.trim(),
      content: assumptionForm.content.trim(),
      confidence: Number(assumptionForm.confidence) || 50,
    })
    setAssumptions((current) => [response.data.data, ...current])
    setAssumptionForm(emptyAssumptionForm)
  }

  const handleCreateGate = async (event) => {
    event.preventDefault()
    if (!gateForm.name.trim()) return
    const response = await createGate({
      project_id: projectId,
      name: gateForm.name.trim(),
      required_evidence: gateForm.required_evidence.trim(),
      owner_group: gateForm.owner_group,
      status: 'pending',
    })
    setGates((current) => [response.data.data, ...current])
    setGateForm(emptyGateForm)
  }

  const handleCreateRisk = async (event) => {
    event.preventDefault()
    if (!riskForm.title.trim()) return
    const response = await createRisk({
      project_id: projectId,
      title: riskForm.title.trim(),
      level: riskForm.level,
      mitigation: riskForm.mitigation.trim(),
      status: 'open',
    })
    setRisks((current) => [response.data.data, ...current])
    setRiskForm(emptyRiskForm)
  }

  const handleSubmitTask = async (task) => {
    const result = (taskResultById[task.id] || '').trim()
    if (!result) return
    const response = await submitTask(task.id, { result, evidence_ids: [] })
    setTasks((current) => current.map((item) => (item.id === task.id ? response.data.data : item)))
    setTaskResultById((current) => ({ ...current, [task.id]: '' }))
  }

  const handleSearchCases = async (event) => {
    event.preventDefault()
    const response = await searchCases(caseKeyword.trim())
    setCases(response.data.data || [])
  }

  const handleShareReport = async () => {
    const response = await shareReport(projectId, {
      version_id: project?.current_version_id,
      expires_in_days: 7,
    })
    setShareUrl(response.data.data.share_url)
    setMessage('报告分享链接已生成')
  }

  const handleGenerateFeasibilityReport = async () => {
    if (reportBusy) return
    setReportBusy(true)
    setMessage('')
    try {
      const response = await generateFeasibilityReport(projectId, {
        version_id: project?.current_version_id,
        use_ai_copy: false,
      })
      const report = response.data.data
      const downloadUrl = report.download_url?.startsWith('/')
        ? `${(import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')}${report.download_url}`
        : report.download_url
      const normalized = { ...report, download_url: downloadUrl }
      setFeasibilityReport(normalized)
      if (report.evidence) {
        setEvidences((current) => [report.evidence, ...current])
      }
      setMessage('报告已生成，可下载核验')
    } catch {
      setMessage('报告生成失败，请先保存完整测算参数（含税费与服务费），再重试。')
    } finally {
      setReportBusy(false)
    }
  }

  const handleGenerateReferenceDecisionReport = async () => {
    if (reportBusy) return
    setReportBusy(true)
    setMessage('')
    try {
      const response = await generateReferenceDecisionReport(projectId)
      const report = response.data.data
      const downloadUrl = report.download_url?.startsWith('/')
        ? `${(import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')}${report.download_url}`
        : report.download_url
      const normalized = { ...report, download_url: downloadUrl }
      setReferenceDecisionReport(normalized)
      if (report.evidence) {
        setEvidences((current) => [report.evidence, ...current])
      }
      setMessage(report.reused ? '报告输入未变化，已返回已有报告' : '决策参考报告已生成，可下载核验')
    } catch {
      setMessage('报告生成失败，请先上传并标记报告参考材料，再重试。')
    } finally {
      setReportBusy(false)
    }
  }

  const handleFinanceSaved = async () => {
    const [projectResponse, versionsResponse] = await Promise.all([
      getProject(projectId), listProjectVersions(projectId),
    ])
    setProject(projectResponse.data.data)
    setVersions(versionsResponse.data.data || [])
    setFeasibilityReport(null)
    setShareUrl('')
  }
  if (status === 'loading') {
    return <div className="state-panel">正在加载项目详情...</div>
  }

  if (status === 'error' || !project) {
    return (
      <div className="state-panel error">
        <strong>未能加载项目详情</strong>
        <span>请确认后端服务可用后重试。</span>
        <Link className="button button-secondary" to="/">返回工作台</Link>
      </div>
    )
  }

  return (
    <div className="page-stack project-detail-page">
      <Link className="back-link" to="/">← 返回工作台</Link>

      <section className="page-lead">
        <div>
          <span className="eyebrow">{[project.artist_name, project.city, project.venue].filter(Boolean).join(' · ') || 'PROJECT'}</span>
          <h2>{project.name}</h2>
          <p>集中管理项目版本、事实证据、假设、关卡、风险、任务与报告分享。</p>
        </div>
        <div className="button-row">
          <Link className="button button-secondary" to={`/operations/decision?project=${projectId}`}>决策风控报告</Link>
          <button className="button button-secondary" type="button" disabled={reportBusy} onClick={handleGenerateReferenceDecisionReport}>{reportBusy ? '报告生成中…' : '生成决策参考报告'}</button>
          <button className="button button-secondary" type="button" disabled={reportBusy} onClick={handleGenerateFeasibilityReport}>{reportBusy ? '报告生成中…' : '生成可行性报告'}</button>
          <button className="button button-primary" type="button" onClick={handleShareReport}>生成分享链接</button>
        </div>
      </section>

      <DecisionReview facts={facts} evidences={evidences} risks={risks} gates={gates} />
      <ProjectFinance key={projectId} project={project} onSaved={handleFinanceSaved} />
      <ReportSuite key={`reports-${projectId}`} projectId={projectId} />

      <section className="metric-grid" aria-label="项目关键指标">
        {metrics.map((metric) => (
          <article className={`metric-card${metric.tone ? ` ${metric.tone}` : ''}`} key={metric.label}>
            <span className="sr-only">{metric.label} {metric.value}</span>
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
            <small>{metric.delta}</small>
          </article>
        ))}
      </section>

      {(tasks.length > 0 || hasScenarioChart) && (
        <section className="content-grid content-grid-wide">
          <article className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">EXECUTION</span>
                <h3>项目进度</h3>
              </div>
            </div>
            {tasks.length > 0 && (
              <ProgressRing
                percent={taskCompletion}
                label="任务完成率"
                caption={`已完成 ${Math.round(taskCompletion)}% · 剩余 ${100 - Math.round(taskCompletion)}%（${doneTasks}/${tasks.length} 项）`}
                tone="green"
              />
            )}
          </article>

          {hasScenarioChart && (
            <article className="panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">SCENARIOS</span>
                  <h3>三情景利润对比</h3>
                </div>
              </div>
              <ScenarioBarChart items={scenarioChartItems} note="同一测算公式版本 · 金额单位为元" />
            </article>
          )}
        </section>
      )}

      {(shareUrl || message) && (
        <section className="panel">
          {message && <div className="inline-message success">{message}</div>}
          {shareUrl && <div className="inline-message success">{shareUrl}</div>}
          {feasibilityReport?.download_url && (
            <a className="button button-secondary" href={feasibilityReport.download_url} onClick={(event) => downloadGeneratedReport(event, feasibilityReport)} download>
              {feasibilityReport.file_name || '下载可行性研究报告'}
            </a>
          )}
          {referenceDecisionReport?.download_url && (
            <a className="button button-secondary" href={referenceDecisionReport.download_url} onClick={(event) => downloadGeneratedReport(event, referenceDecisionReport)} download>
              {referenceDecisionReport.file_name || '下载决策参考报告'}
            </a>
          )}
        </section>
      )}

      <section className="content-grid content-grid-wide">
        <article className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">VERSIONS</span>
              <h3>版本留痕</h3>
            </div>
            <span className="section-count">{versions.length} 个版本</span>
          </div>
          <DataList
            emptyText="暂无版本记录"
            items={versions}
            renderItem={(version) => (
              <span key={version.id}>
                V{version.version_no}
                <strong>{statusLabel(version.status)}</strong>
                <small>{version.finance_result?.total_cost ? `总成本 ¥${formatNumber(version.finance_result.total_cost)}` : '输入快照已留存'}</small>
              </span>
            )}
          />
        </article>

        <LiveAnalysis key={projectId} projectId={projectId} onEvidenceChanged={async () => {
          const response = await listEvidences(projectId)
          setEvidences(response.data.data || [])
        }} />
      </section>

      <section className="project-detail-grid">
        <article className="panel" id="project-facts">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">FACTS</span>
              <h3>事实核查</h3>
            </div>
          </div>
          <DataList
            emptyText="暂无事实记录"
            items={facts}
            renderItem={(fact) => (
              <span key={fact.id}>
                {fact.title}
                <strong>{statusLabel(fact.status)}</strong>
                <small>{fact.content || '暂无说明'}{fact.source ? ` · ${fact.source}` : ''}</small>
                {fact.status !== 'verified' && (
                  <button className="button button-secondary" type="button" onClick={() => handleVerifyFact(fact)}>核验通过</button>
                )}
              </span>
            )}
          />
          <form className="compact-form" onSubmit={handleCreateFact}>
            <label className="field">
              <span>事实标题</span>
              <input value={factForm.title} onChange={(event) => setField(setFactForm, 'title', event.target.value)} />
            </label>
            <label className="field">
              <span>事实内容</span>
              <input value={factForm.content} onChange={(event) => setField(setFactForm, 'content', event.target.value)} />
            </label>
            <label className="field">
              <span>事实来源</span>
              <input value={factForm.source} onChange={(event) => setField(setFactForm, 'source', event.target.value)} />
            </label>
            <button className="button button-primary" type="submit">添加事实</button>
          </form>
        </article>

        <article className="panel" id="project-evidences">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">EVIDENCES</span>
              <h3>证据材料</h3>
            </div>
          </div>
          <DataList
            emptyText="暂无证据材料"
            items={evidences}
            renderItem={(evidence) => (
              <span key={evidence.id}>
                {evidence.name}
                <strong>{statusLabel(evidence.status)}</strong>
                <small>{evidence.source || evidence.evidence_type || '未标注来源'}</small>
              </span>
            )}
          />
          <form className="compact-form" onSubmit={handleCreateEvidence}>
            <label className="field">
              <span>证据名称</span>
              <input value={evidenceForm.name} onChange={(event) => setField(setEvidenceForm, 'name', event.target.value)} />
            </label>
            <label className="field">
              <span>证据链接</span>
              <input value={evidenceForm.file_url} onChange={(event) => setField(setEvidenceForm, 'file_url', event.target.value)} />
            </label>
            <label className="field">
              <span>证据来源</span>
              <input value={evidenceForm.source} onChange={(event) => setField(setEvidenceForm, 'source', event.target.value)} />
            </label>
            <button className="button button-primary" type="submit">上传证据</button>
          </form>
        </article>

        <article className="panel" id="project-assumptions">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">ASSUMPTIONS</span>
              <h3>关键假设</h3>
            </div>
          </div>
          <DataList
            emptyText="暂无假设"
            items={assumptions}
            renderItem={(assumption) => (
              <span key={assumption.id}>
                {assumption.title}
                <strong>{assumption.confidence}%</strong>
                <small>{assumption.content || statusLabel(assumption.status)}</small>
              </span>
            )}
          />
          <form className="compact-form" onSubmit={handleCreateAssumption}>
            <label className="field">
              <span>假设标题</span>
              <input value={assumptionForm.title} onChange={(event) => setField(setAssumptionForm, 'title', event.target.value)} />
            </label>
            <label className="field">
              <span>假设说明</span>
              <input value={assumptionForm.content} onChange={(event) => setField(setAssumptionForm, 'content', event.target.value)} />
            </label>
            <button className="button button-primary" type="submit">添加假设</button>
          </form>
        </article>

        <article className="panel" id="project-gates">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">GATES</span>
              <h3>推进关卡</h3>
            </div>
          </div>
          <DataList
            emptyText="暂无关卡"
            items={gates}
            renderItem={(gate) => (
              <span key={gate.id}>
                {gate.name}
                <strong>{statusLabel(gate.status)}</strong>
                <small>{gate.required_evidence || '未设置证据'}{gate.owner_group ? ` · ${gate.owner_group}` : ''}</small>
              </span>
            )}
          />
          <form className="compact-form" onSubmit={handleCreateGate}>
            <label className="field">
              <span>关卡名称</span>
              <input value={gateForm.name} onChange={(event) => setField(setGateForm, 'name', event.target.value)} />
            </label>
            <label className="field">
              <span>所需证据</span>
              <input value={gateForm.required_evidence} onChange={(event) => setField(setGateForm, 'required_evidence', event.target.value)} />
            </label>
            <button className="button button-primary" type="submit">添加关卡</button>
          </form>
        </article>

        <article className="panel" id="project-risks">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">RISKS</span>
              <h3>风险评估</h3>
            </div>
          </div>
          <DataList
            emptyText="暂无风险"
            items={risks}
            renderItem={(risk) => (
              <span key={risk.id}>
                {risk.title}
                <strong>{statusLabel(risk.level)}</strong>
                <small>{risk.mitigation || statusLabel(risk.status)}</small>
              </span>
            )}
          />
          <form className="compact-form" onSubmit={handleCreateRisk}>
            <label className="field">
              <span>风险标题</span>
              <input value={riskForm.title} onChange={(event) => setField(setRiskForm, 'title', event.target.value)} />
            </label>
            <label className="field">
              <span>缓释方案</span>
              <input value={riskForm.mitigation} onChange={(event) => setField(setRiskForm, 'mitigation', event.target.value)} />
            </label>
            <button className="button button-primary" type="submit">添加风险</button>
          </form>
        </article>

        <article className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">TASKS</span>
              <h3>任务提交</h3>
            </div>
          </div>
          <DataList
            emptyText="暂无任务"
            items={tasks}
            renderItem={(task) => (
              <span key={task.id}>
                {task.title}
                <strong>{statusLabel(task.status)}</strong>
                <small>{task.result || task.description || task.due_date || '暂无说明'}</small>
                {task.status !== 'submitted' && (
                  <div className="inline-edit-form">
                    <label className="field">
                      <span>任务提交结果</span>
                      <input value={taskResultById[task.id] || ''} onChange={(event) => setTaskResultById((current) => ({ ...current, [task.id]: event.target.value }))} />
                    </label>
                    <button className="button button-primary" type="button" onClick={() => handleSubmitTask(task)}>提交任务</button>
                  </div>
                )}
              </span>
            )}
          />
        </article>
      </section>

      <section className="panel market-dossier-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">MARKET DOSSIER</span>
            <h3>市场资料对照</h3>
          </div>
          <span className="section-count">{zhaoYazhiMarketDossier.length} 个 Sheet</span>
        </div>

        <form className="market-fact-form" onSubmit={handleCreateMarketFact}>
          <label className="field">
            <span>资料条目</span>
            <input value={marketFactForm.title} onChange={(event) => setField(setMarketFactForm, 'title', event.target.value)} />
          </label>
          <label className="field field-wide">
            <span>人工资料内容</span>
            <input value={marketFactForm.content} onChange={(event) => setField(setMarketFactForm, 'content', event.target.value)} />
          </label>
          <label className="field">
            <span>人工资料来源</span>
            <input value={marketFactForm.source} onChange={(event) => setField(setMarketFactForm, 'source', event.target.value)} />
          </label>
          <button className="button button-primary" type="submit">写入人工事实</button>
        </form>

        <div className="dossier-grid">
          {zhaoYazhiMarketDossier.map((sheet) => (
            <article className="dossier-sheet" key={sheet.sheet}>
              <div className="dossier-sheet-heading">
                <strong>{sheet.sheet}</strong>
                <small>{sheet.rows.length} 条数据</small>
              </div>
              <div className="dossier-row-list">
                {sheet.rows.map((row) => {
                  const primary = row.cells[sheet.headers[0]]
                  const secondary = sheet.headers.slice(1, 3).map((header) => row.cells[header]).filter(Boolean).join(' · ')

                  return (
                    <div className="dossier-row" key={row.id}>
                      <div className="dossier-row-main">
                        <b>{primary}</b>
                        <small>{secondary}</small>
                      </div>
                      <div className="dossier-row-meta">
                        <span>系统落点</span>
                        <strong>{row.systemTarget}</strong>
                      </div>
                      <div className="dossier-row-meta">
                        <span>处理方式</span>
                        <strong>{row.handling}</strong>
                      </div>
                      {row.capture && (
                        <button className="button button-secondary" type="button" onClick={() => handleScheduleCapture(row)}>
                          安排抓取
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </article>
          ))}
        </div>

        <div className="external-job-list">
          <strong>公开资料采集与抓取任务</strong>
          {externalJobs.length === 0 ? (
            <small>暂无记录</small>
          ) : (
            externalJobs.map((job) => (
              <span key={job.id}>
                <b>{job.query}</b>
                <small>
                  {job.purpose === 'public_collection'
                    ? `自动公开采集 · ${job.parameters?.run_date || '待执行'} · 待核验`
                    : '人工创建任务'}
                  {typeof job.result?.item_count === 'number' ? ` · ${job.result.item_count} 条资料` : ''}
                </small>
                <em>{statusLabel(job.status)} · {job.provider}</em>
              </span>
            ))
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">CASES</span>
            <h3>历史案例检索</h3>
          </div>
        </div>
        <form className="compact-form inline-form" onSubmit={handleSearchCases}>
          <label className="field">
            <span>案例搜索</span>
            <input value={caseKeyword} onChange={(event) => setCaseKeyword(event.target.value)} placeholder="按项目、艺人、城市或场馆搜索" />
          </label>
          <button className="button button-primary" type="submit">搜索案例</button>
        </form>
        <DataList
          emptyText="暂无匹配案例"
          items={cases}
          renderItem={(item) => (
            <span key={item.project_id}>
              {item.name}
              <strong>{statusLabel(item.status)}</strong>
              <small>{[item.artist_name, item.city, item.venue].filter(Boolean).join(' · ')}</small>
            </span>
          )}
        />
      </section>
    </div>
  )
}
