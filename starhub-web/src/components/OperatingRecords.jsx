import { useRef, useState } from 'react'
import { Fields, Values, kindLabels, parseFields, recordFields, statusLabels } from '../pages/decisionFields'
import ScoreBreakdown from './ScoreBreakdown'

const kindsByRole = { Organizer: ['incremental', 'brand_match', 'city_fit', 'artist_benchmark'], Brand: ['sponsorship', 'brand_match'], Investor: ['investment'], Government: ['asset', 'impact', 'city_fit'],
  Artist: ['artist_post', 'artist_metrics', 'artist_benchmark'], Audience: ['wishlist', 'checkin'] }
const auxiliary = kind => ['brand_match', 'city_fit', 'artist_benchmark'].includes(kind)
const sponsorDetails = {
  '投入拆分与估值依据': ['cash_investment','in_kind_investment','valuation_source'],
  '曝光与权益价值': ['onsite_exposures','media_exposures','onsite_cpm','media_cpm','rights_value'],
  '销售与归因': ['actual_sales_profit','sales_source','attribution_period'],
  '目标受众': ['target_audience','audience_age','audience_city','purchasing_power','interests'],
  '交付与凭证': ['deliverables','evidence_ids'],
  '结算与复盘': ['settlement_recommendation','review_summary'],
}
function SponsorFields({fields,values,setValues}) {
  const [section,setSection]=useState('')
  return <>
    <Fields fields={fields.filter(f=>f.key==='investment')} values={values} setValues={setValues}/>
    <p className="role-muted">只填记录名称就能保存。金额未确定时请留空，之后可在已保存记录中继续补充。</p>
    <label>补充明细（选填）<select value={section} onChange={e=>setSection(e.target.value)}>
      <option value="">暂不补充</option>
      {Object.entries(sponsorDetails).map(([name,keys])=><option key={name} value={name}>{name}{keys.some(key=>values[key]!=null && values[key]!=='')?' · 已填写':''}</option>)}
    </select></label>
    {section && <Fields fields={fields.filter(f=>sponsorDetails[section].includes(f.key))} values={values} setValues={setValues}/>}
    {section === '销售与归因' && <p className="role-muted">实际销售 ROI 仅在填写销售来源和归因区间、关联本项目证明材料并完成核验后计算。可以先保存记录。</p>}
    {section === '结算与复盘' && <p className="role-muted">结算建议与摘要随项目记录保存，不触发付款，也不代替权益验收。</p>}
  </>
}
const needsProject = kind => auxiliary(kind) || ['incremental', 'sponsorship', 'investment', 'impact', 'asset', 'artist_metrics'].includes(kind)
export default function OperatingRecords({ role, onlyKind, data, selectedProject, mutate, busy, onError }) {
  const allowed = onlyKind ? [onlyKind] : kindsByRole[role]
  const [kind, setKind] = useState(allowed[0]), [title, setTitle] = useState(''), [values, setValues] = useState({})
  const [flows, setFlows] = useState([]), [editing, setEditing] = useState(null), [proofs, setProofs] = useState(''), [note, setNote] = useState('')
  const draftKey = useRef(crypto.randomUUID())
  const [modelRule, setModelRule] = useState(''), [metrics, setMetrics] = useState({})
  const modelRules = (data.rules || []).filter(r => r.config.auxiliary_models?.[kind])
  const model = modelRules.find(r => r.id === Number(modelRule))?.config.auxiliary_models[kind]
  const fields = [...recordFields[kind], ...(['artist_post', 'wishlist', 'checkin'].includes(kind) ? [] : [{ key: 'evidence_ids', label: '证明材料编号（逗号分隔）', type: 'ids' }])]
  const simpleSponsor=role==='Brand' && kind==='sponsorship'
  const records = data.records.filter(r => allowed.includes(r.kind) && (!onlyKind || Number(selectedProject) === r.project_id))
  async function save(e) {
    e.preventDefault()
    try {
      const payload = parseFields(fields, values)
      if (auxiliary(kind)) {
        payload.rule_version_id = Number(modelRule)
        payload.source = values.source || ''
        payload.metrics = Object.fromEntries(Object.entries(metrics).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)]))
      }
      if (kind === 'investment') payload.cashflows = flows.map(f => ({ date: f.date, amount: Number(f.amount) }))
      if (await mutate('records', { kind, title, payload, record_key: editing?.record_key || draftKey.current,
        ...(editing ? { revision: editing.revision } : {}), ...(needsProject(kind) || editing?.project_id ? { project_id: editing?.project_id || Number(selectedProject) } : {}) })) {
        setTitle(''); setValues({}); setMetrics({}); setFlows([]); setEditing(null); draftKey.current = crypto.randomUUID()
      }
    } catch (e) { onError(e.message) }
  }
  function edit(row) {
    setKind(row.kind); setTitle(row.title); setEditing(row)
    setValues(Object.fromEntries(Object.entries(row.payload).filter(([, v]) => typeof v !== 'object' || Array.isArray(v)).map(([k, v]) => [k, Array.isArray(v) ? v.filter(x => typeof x !== 'object').join(',') : typeof v === 'boolean' ? String(v) : v ?? ''])))
    setFlows(row.payload.cashflows || [])
    setModelRule(String(row.payload.rule_version_id || '')); setMetrics(row.payload.metrics || {})
  }
  async function verify(row) {
    try {
      const ids = parseFields([{ key: 'evidence_ids', type: 'ids' }], { evidence_ids: proofs }).evidence_ids || []
      await mutate(`records/${row.id}/verify`, { evidence_ids: ids, note })
    } catch (e) { onError(e.message) }
  }
  return <>
    {(role !== 'Brand' || data.projects.length > 0) && <section className="panel"><div className="panel-heading"><h3>{editing ? '修改经营记录' : '新增经营记录'}</h3><span>真实参数，缺项不计算</span></div>
      <form onSubmit={save}><div className="decision-form-grid">{!onlyKind && <label>记录类型<select aria-label="记录类型" value={kind} disabled={Boolean(editing)} onChange={e => { setKind(e.target.value); setValues({}); setMetrics({}); setModelRule(''); setFlows([]) }}>{allowed.map(k => <option key={k} value={k}>{kindLabels[k]}</option>)}</select></label>}
        <label>记录名称<input required aria-label="记录名称" value={title} onChange={e => setTitle(e.target.value)} /></label></div>
        {needsProject(kind) && !selectedProject && <p className="role-disclosure">请先选择已授权项目。</p>}
        {simpleSponsor ? <SponsorFields key={editing?.id || draftKey.current} fields={fields} values={values} setValues={setValues}/> : <Fields fields={fields} values={values} setValues={setValues} />}
        {auxiliary(kind) && <>
          <label>辅助评分规则版本<select required aria-label="辅助评分规则版本" value={modelRule} onChange={e => { setModelRule(e.target.value); setMetrics({}) }}><option value="">选择已配置的模型版本</option>{modelRules.map(r => <option key={r.id} value={r.id}>v{r.version_no} · {r.name} · {statusLabels[r.status]}</option>)}</select></label>
          {!modelRules.length && <p className="role-disclosure">请由项目运营安装或配置完整规则包。</p>}
          {model && <><p>{model.source}。{kind === 'artist_benchmark' ? '输入相对已核验参考基准的系数，超过1时保留原值、评分封顶。' : '逐项填写有来源的0–1比例。'}</p>
            <Fields fields={model.criteria.map(c => ({ key: c.key, label: `${c.label}（${kind === 'artist_benchmark' ? '基准系数' : '0–1'}）`, type: 'number' }))} values={metrics} setValues={setMetrics} /></>}
          <label>指标来源与参考基准<textarea required aria-label="指标来源与参考基准" value={values.source || ''} onChange={e => setValues(old => ({ ...old, source: e.target.value }))} /></label>
        </>}
        {kind === 'investment' && <fieldset className="decision-cashflows"><legend>实际日期现金流（投入为负，回款为正）</legend>
          {flows.map((f, i) => <div className="decision-flow-row" key={i}><input type="date" required aria-label={`现金流${i + 1}日期`} value={f.date} onChange={e => setFlows(old => old.map((x, j) => i === j ? { ...x, date: e.target.value } : x))} />
            <input type="number" step="any" required aria-label={`现金流${i + 1}金额`} value={f.amount} onChange={e => setFlows(old => old.map((x, j) => i === j ? { ...x, amount: e.target.value } : x))} />
            <button type="button" className="button button-secondary" onClick={() => setFlows(old => old.filter((_, j) => i !== j))}>移除</button></div>)}
          <button type="button" className="button button-secondary" onClick={() => setFlows(old => [...old, { date: '', amount: '' }])}>添加现金流</button></fieldset>}
        <div className="collab-actions">{editing && <button type="button" className="button button-secondary" onClick={() => { setEditing(null); setValues({}); setTitle('') }}>取消修改</button>}<button className="button button-primary" disabled={busy || (needsProject(kind) && !selectedProject)}>保存测算记录</button></div>
      </form>
    </section>}
    <section className="panel"><h3>已保存记录</h3>{!records.length && <p className="role-muted">{role === 'Brand' ? '暂无记录' : '暂无经营记录，录入后展示实际计算结果。'}</p>}
      {records.map(row => <article className="decision-record" key={row.id}><div className="workspace-compact-row"><div><strong>{row.title}</strong><small>{kindLabels[row.kind]} · {statusLabels[row.status]} · 修订 {row.revision}</small></div><button className="button button-secondary" onClick={() => edit(row)}>编辑</button></div>
        {auxiliary(row.kind) ? <ScoreBreakdown result={row.result} /> : <Values values={row.result} />}
        {row.kind === 'sponsorship' && row.payload.actual_sales_profit != null && row.result.sales_roi == null &&
          <p className="role-muted">实际销售 ROI 待补齐：请核对投入、销售来源、归因区间与已核验的销售凭证。</p>}
        {row.kind === 'sponsorship' && (row.payload.settlement_recommendation || row.payload.review_summary) &&
          <Values values={{settlement_recommendation:row.payload.settlement_recommendation,review_summary:row.payload.review_summary}} />}
        <details><summary>查看参数与来源</summary><Values values={row.payload} />{auxiliary(row.kind) && <p>来源：{row.payload.source} · 规则 #{row.payload.rule_version_id} · 模型快照随记录保存</p>}</details>
        {!['artist_post', 'wishlist', 'checkin'].includes(row.kind) && <details><summary>人工核验经营数据</summary><div className="decision-form-grid">
          <label>已核验材料编号<input aria-label={`记录${row.id}核验材料编号`} value={proofs} onChange={e => setProofs(e.target.value)} /></label>
          <label>核验说明<input aria-label={`记录${row.id}核验说明`} value={note} onChange={e => setNote(e.target.value)} /></label></div>
          <button className="button button-secondary" disabled={busy || !proofs || !note} onClick={() => verify(row)}>核验这条记录</button></details>}
      </article>)}
    </section>
  </>
}
