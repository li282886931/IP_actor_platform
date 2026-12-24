import { useEffect, useRef, useState } from 'react'
import { getProductSupplement, supplementMutation } from '../decisionApi'
import { loadErrorMessage } from '../utils/loadErrorMessage'
import { apiErrorMessage } from '../httpClient'
import './productSupplement.css'

const scenarioNames = { conservative: '保守', base: '基准', optimistic: '乐观' }
const states = { vetoed: '硬否决拦截', pending_input: '待补齐参数', pending_verification: '待核验', requires_plan: '需整改方案', ready_for_review: '待人工审核', verified: '已核验', overdue: '已逾期', pending: '待核验', calculated: '已计算' }
const artistLabels = { fans: '粉丝量', city_heat: '城市热度', project_fit: '项目匹配', historical_boxoffice: '历史票房', schedule: '档期', cost: '成本', expected_tickets: '预计带票', price_support: '票价支撑', cross_region: '跨域拉动', cost_efficiency: '成本效率' }
const vetoNames = { S_V1: '未获批文已启动预售', S_V2: '缺少场馆级验证却安排头牌', S_V3: '保本率超过本地已验证上限及容许差值', S_V4: '敞口超限且无联合主办', S_V5: '涉港澳台报批提前期不足' }
const missingNames = { total_cost: '总成本', gift_cost_in_budget: '赠票预算口径', ticket_source: '票池来源', cost_source: '成本来源', gate_source: '门禁来源', tickets: '分档票池', show_date: '演出日期', permit_received: '批文状态', presale_started: '预售状态', headliner: '头牌安排', venue_level_verified: '场馆级验证', local_occupancy_cap: '本地已验证上座率上限', nonrefundable_spend: '不可逆敞口', joint_organizer: '联合主办状态', regional_artist: '港澳台艺人情况', regional_application_lead_days: '报批提前期', presale_ratio: '累计销量比例', clearances: '逐首清权凭证', complete_32_rules_report: '已核验的完整32条规则报告', artist_weights: '10维双权重', artists: '候选艺人', artist_metrics_or_identity: '艺人指标与身份凭证', positive_sellable_ticket_pool: '有金额的可售票池' }
const missingLabel = key => missingNames[key] || (key.startsWith('risk_scores.') ? '风险评分维度' : key.startsWith('checkpoints.') ? '六节点凭证' : key.startsWith('tickets.') ? `票档${key.split('.')[1]}${scenarioNames[key.split('.')[2]] || ''}销量` : '核验参数')
const sourceFields = [['source', '来源名称'], ['source_url', '来源链接', 'url'], ['caliber', '统计口径'], ['statistical_date', '统计日期', 'date'], ['version', '口径版本'], ['evidence_ids', '证明材料编号（逗号分隔）']]
const configFields = [['name', '版本名称'], ['source', '规则与财务依据'], ['effective_date', '生效日期', 'date'], ['signer', '签字人'], ['rollback_note', '回退说明'], ['evidence_ids', '已核验配置材料编号'], ['net_ticket_rate', '净票房系数', 'number'], ['commission_rate', '到账计佣比例', 'number'], ['exposure_limit', '敞口占比上限', 'number'], ['closing_sales_floor', 'T-30销量止损线', 'number'], ['local_occupancy_margin', '本地上限容许差值', 'number'], ['regional_application_days', '港澳台报批提前天数', 'number']]
const money = value => value == null ? '待补齐' : `${Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 2 })} 元`
const ratio = value => value == null ? '待补齐' : `${(value * 100).toFixed(2)}%`
function ids(value) {
  if (Array.isArray(value)) return value
  if (!value) return []
  const list = String(value).split(/[,，\s]+/).filter(Boolean).map(Number)
  if (list.some(n => !Number.isInteger(n) || n <= 0)) throw new Error('证明材料编号须为正整数，以逗号分隔')
  return [...new Set(list)]
}
function numeric(value, label, required = false) {
  if (value === '' || value == null) { if (required) throw new Error(`请补齐${label}`); return undefined }
  const result = Number(value)
  if (!Number.isFinite(result) || result < 0) throw new Error(`${label}须为非负数字`)
  return result
}
function sourceValue(value) {
  if (!value?.source && !value?.caliber && !value?.statistical_date) return null
  if (!value.source || !value.caliber || !value.statistical_date || !value.version) throw new Error('请补齐来源、口径、统计日期与版本')
  return { ...value, tier: value.tier || 'third', status: value.status || 'pending', evidence_ids: ids(value.evidence_ids), source_url: value.source_url || '' }
}
function Input({ label, type = 'text', value, onChange, required = false, max }) {
  return <label>{label}<input aria-label={label} type={type} min={type === 'number' ? 0 : undefined} max={max} step={type === 'number' ? 'any' : undefined} required={required} value={value ?? ''} onChange={e => onChange(e.target.value)} /></label>
}
function Bool({ label, value, onChange }) {
  return <label>{label}<select aria-label={label} value={value == null ? '' : String(value)} onChange={e => onChange(e.target.value === '' ? null : e.target.value === 'true')}><option value="">待补齐</option><option value="true">是</option><option value="false">否</option></select></label>
}
function SourceEditor({ value = {}, onChange, prefix = '共同来源' }) {
  const set = (k, v) => onChange({ ...value, [k]: v })
  return <details className="supplement-source"><summary>{prefix} · {value.source || '录入来源与口径'}</summary><div className="decision-form-grid">
    {sourceFields.map(([k, label, type]) => <Input key={k} label={`${prefix}${label}`} type={type} value={Array.isArray(value[k]) ? value[k].join(',') : value[k]} onChange={v => set(k, v)} />)}
    <label>来源层级<select aria-label={`${prefix}层级`} value={value.tier || 'third'} onChange={e => set('tier', e.target.value)}><option value="first">一手：流水、盖章、核销、问卷</option><option value="second">二手：协会、政府、场馆</option><option value="third">三手：媒体、巡演资料</option></select></label>
    <label>核验状态<select aria-label={`${prefix}核验状态`} value={value.status || 'pending'} onChange={e => set('status', e.target.value)}><option value="pending">待核验</option><option value="verified">已核验（须项目凭证）</option></select></label>
  </div></details>
}
function SourceNote({ source }) {
  return source ? <p className="role-muted">来源：{source.source} · {source.caliber} · {source.statistical_date} · {source.version} · {states[source.status] || '待核验'} {source.source_url && <a href={source.source_url} target="_blank" rel="noreferrer">原始记录</a>} {source.evidence_ids?.length > 0 && `· 材料 #${source.evidence_ids.join('、#')}`}</p> : <p className="role-muted">来源待补齐</p>
}
function RecordRows({ name, rows, setRows, fields, empty, commonSource }) {
  const update = (index, key, value) => setRows(rows.map((r, i) => i === index ? { ...r, [key]: value } : r))
  return <>{commonSource !== undefined && <p className="role-muted">新增记录采用共同来源；可逐条展开修改。</p>}{!rows.length && <p className="role-muted">暂无记录</p>}{rows.map((row, i) => <div className="supplement-row" key={i}>
    <div className="decision-form-grid">{fields.map(([key, label, type, options]) => options ? <label key={key}>{label}<select aria-label={`${name}${i + 1}${label}`} value={row[key] ?? options[0][0]} onChange={e => update(i, key, e.target.value)}>{options.map(([k, text]) => <option key={k} value={k}>{text}</option>)}</select></label> : <Input key={key} label={`${name}${i + 1}${label}`} type={type} value={row[key]} onChange={v => update(i, key, v)} />)}</div>
    {commonSource !== undefined && <SourceEditor prefix={`${name}${i + 1}来源`} value={row.source || commonSource} onChange={v => update(i, 'source', v)} />}
    <button type="button" className="button button-secondary" onClick={() => setRows(rows.filter((_, j) => j !== i))}>移除{name}{i + 1}</button>
  </div>)}<button type="button" className="button button-secondary" onClick={() => setRows([...rows, { ...empty }])}>添加{name}</button></>
}
function Result({ record, onDispatch, busy }) {
  if (!record) return <p className="role-muted">暂无记录</p>
  const r = record.payload.result
  return <div className="supplement-result"><div className="panel-heading"><h3>补充报告 #{record.id}</h3><span>{states[r.status] || r.status} · 配置 #{record.payload.config_id}</span></div>
    <p>{r.notice}</p>
    {r.vetoes.map(k => <p className="decision-alert" key={k}>{vetoNames[k] || k}</p>)}
    <dl className="decision-report-summary"><div><dt>纯票房保本率</dt><dd>{ratio(r.finance.pure_breakeven)}</dd></div><div><dt>赠票票面成本</dt><dd>{money(r.finance.gift_face_cost)}</dd></div><div><dt>风险自检</dt><dd>{r.risk.value == null ? '待补齐' : `${r.risk.value} / 120`}</dd></div></dl>
    <p>{r.finance.formula}</p><div className="supplement-table-wrap"><table><caption>逐档三情景测算</caption><thead><tr><th>情景</th><th>销量</th><th>加权均价</th><th>净票房</th><th>纯票房净结果</th><th>招商缺口</th></tr></thead><tbody>{r.finance.scenarios.map(s => <tr key={s.key}><th>{scenarioNames[s.key]}</th><td>{s.sold}</td><td>{money(s.weighted_price)}</td><td>{money(s.net)}</td><td>{money(s.profit)}</td><td>{money(s.sponsorship_gap)}</td></tr>)}</tbody></table></div>
    <details><summary>逐档收入与四组评分</summary>{r.finance.scenarios.map(s => <p key={s.key}>{scenarioNames[s.key]}：{s.tiers.map(t => `${t.name} ${t.sold}张 / ${money(t.gross)}`).join('；')}</p>)}{r.risk.groups.map(g => <p key={g.key}>{g.label}：{g.value} / {g.max}{r.risk.value == null && '（仅已录入维度）'}</p>)}</details>
    <h4>六节点与付款冻结</h4>{r.checkpoints.map(c => <p key={c.key}>{c.date || '日期待补齐'} · {c.label} · {states[c.status]}{c.payment_frozen && ' · 后续付款冻结标记'}</p>)}
    {r.plan_triggers.length > 0 && <p className="decision-alert warning">整改提醒：{r.plan_triggers.map(k => k === 'closing_stop_loss' ? 'T-30销量低于止损线' : k.startsWith('checkpoint_') ? '到期节点凭证待补齐' : k).join('、')}</p>}
    <h4>到账招商与权益</h4><p>已核验到账现金 {money(r.sponsorship.received_cash)} · 应计佣金 {money(r.sponsorship.commission)} · 未计佣金额 {money(r.sponsorship.excluded_amount)}</p>
    <details><summary>权益交付、艺人双榜与来源</summary>{r.sponsorship.rights.map(right => <div key={right.name}><p>{right.level} · {right.name} ×{right.quantity} · {right.delivery_date} · {right.carrier} · {right.acceptance}</p><SourceNote source={right.source} /></div>)}
      {r.artists.map(a => <div key={a.artist_id}><p>艺人 #{a.artist_id} · 匹配分 {a.selection_score ?? '待补齐'} / 排序 {a.selection_rank ?? '待核验'} · 回本分 {a.finance_score ?? '待补齐'} / 排序 {a.finance_rank ?? '待核验'} · {a.eligible ? '身份门禁已核验' : '身份门禁待核验'}</p><SourceNote source={a.source} /></div>)}
      {r.sources.map((source, i) => <SourceNote key={i} source={source} />)}
      {r.cases.map(c => <p key={c.title}>{c.title} · {c.city} · {c.show_date} · {c.category} · 票房 {money(c.ticket_gross)} · 上座率 {ratio(c.occupancy)} · {c.failure_reason || '成败原因待核实'}</p>)}
      {r.clearances.map(c => <div key={`${c.work}:${c.gate}`}><p>{c.work} · {c.gate} · {states[c.source.status]}</p><SourceNote source={c.source} /></div>)}
    </details>
    <h4>规则派单</h4>{!r.rule_hits.length && <p className="role-muted">暂无记录</p>}{r.rule_hits.map(hit => { const action = r.rule_actions.find(a => a.rule_key === hit.key); return <p key={hit.key}>{hit.key} · {hit.message} {action ? <button type="button" className="button button-secondary" disabled={busy} onClick={() => onDispatch(record.id, hit.key)}>派给负责人 #{action.owner_id}</button> : ' · 待配置负责人'}</p> })}
    {r.missing_fields.length > 0 && <p className="role-disclosure">待补齐：{[...new Set(r.missing_fields.map(missingLabel))].join('、')}</p>}
  </div>
}
export default function ProductSupplement({ projectId, role }) {
  const [workspace, setWorkspace] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [configuration, setConfiguration] = useState({}), [weights, setWeights] = useState({}), [days, setDays] = useState({}), [actions, setActions] = useState([])
  const [configId, setConfigId] = useState(''), [selectedReport, setSelectedReport] = useState(''), [values, setValues] = useState({}), [commonSource, setCommonSource] = useState({}), [review, setReview] = useState({})
  const [tickets, setTickets] = useState([]), [riskScores, setRiskScores] = useState({}), [artists, setArtists] = useState([]), [checkpoints, setCheckpoints] = useState({})
  const [receipts, setReceipts] = useState([]), [rights, setRights] = useState([]), [clearances, setClearances] = useState([]), [cases, setCases] = useState([])
  const mounted = useRef(false), lock = useRef(false), pending = useRef(null), sequence = useRef(0)
  const setValue = (key, value) => setValues(old => ({ ...old, [key]: value }))
  async function load(prefill = false) {
    const seq = ++sequence.current
    try {
      const response = await getProductSupplement(projectId)
      if (!mounted.current || sequence.current !== seq) return
      const data = response.data.data
      setWorkspace(data); setError('')
      if (prefill && data.visibility !== 'external') {
        const config = data.configs[0]
        if (config) { setConfiguration(config.payload.config); setConfigId(String(config.id)); setDays(config.payload.config.checkpoint_days); setActions(config.payload.config.rule_actions); setWeights(Object.fromEntries(config.payload.config.artist_weights.map(w => [w.key, w]))) }
        const saved = data.assessments[0]
        if (saved) { const input = saved.payload.inputs; setValues(input); setTickets(input.tickets); setRiskScores(Object.fromEntries(input.risk_scores.map(s => [s.key, s]))); setArtists(input.artists); setCheckpoints(Object.fromEntries(input.checkpoints.map(c => [c.key, c]))); setReceipts(input.receipts); setRights(input.rights); setClearances(input.clearances); setCases(input.cases); setCommonSource(input.ticket_source || input.cost_source || {}); setSelectedReport(String(saved.id)) }
      }
    } catch (error) { if (mounted.current && sequence.current === seq) setError(loadErrorMessage(error, '产品补充')) }
  }
  useEffect(() => { mounted.current = true; load(true); return () => { mounted.current = false; sequence.current++ } }, [projectId])
  async function write(action, body) {
    if (lock.current) return false
    const signature = JSON.stringify([action, body])
    if (pending.current?.signature !== signature) pending.current = { signature, key: crypto.randomUUID() }
    lock.current = true; setBusy(true); setError('')
    try {
      const response = await supplementMutation(projectId, action, body, pending.current.key)
      pending.current = null
      if (mounted.current) { if (action === 'config') setConfigId(String(response.data.data.id)); if (action === 'assess') setSelectedReport(String(response.data.data.id)); await load() }
      return true
    } catch (e) {
      if (mounted.current) { const detail = e.response?.data?.detail; setError([401,403].includes(e.response?.status) ? apiErrorMessage(e) : typeof detail === 'string' ? detail : Array.isArray(detail) ? detail.map(d => d.type === 'value_error' ? d.msg.replace(/^Value error,\s*/, '') : `请检查${missingNames[d.loc?.at(-1)] || '必填项及数据格式'}`).join('；') : e.message || '保存失败，请重试') }
      if (e.response) pending.current = null
      return false
    } finally { lock.current = false; if (mounted.current) setBusy(false) }
  }
  function run(fn) { try { fn() } catch (e) { setError(e.message) } }
  if (!workspace) return <section className="panel product-supplement"><h3>产品补充</h3>{error ? <div role="alert">{error} <button className="button button-secondary" onClick={() => load(true)}>重试</button></div> : <p role="status">正在加载产品补充…</p>}</section>
  if (workspace.visibility === 'external' || role !== 'Organizer') return <section className="panel product-supplement"><h3>项目核验进度</h3>{!workspace.assessments.length && <p className="role-muted">暂无记录</p>}{workspace.assessments.map(r => <div key={r.id}>{r.checkpoints.map(c => <p key={c.key}>{c.date || '日期待补齐'} · {c.label} · {states[c.status]}</p>)}{r.footnotes?.map((s, i) => <SourceNote key={i} source={s} />)}</div>)}</section>
  const catalog = workspace.catalog || {}, report = workspace.assessments.find(r => String(r.id) === selectedReport) || workspace.assessments[0]
  function getSource(row) {
    const source = sourceValue(row?.source || commonSource)
    if (!source) throw new Error('请为录入记录补齐来源信息')
    return source
  }
  function saveConfig(e) {
    e.preventDefault(); run(() => {
      const config = { ...configuration, tax_mode: configuration.tax_mode || 'custom', finance_confirmed: configuration.finance_confirmed === true,
        evidence_ids: ids(configuration.evidence_ids), checkpoint_days: Object.fromEntries((catalog.checkpoints || []).map(c => [c.key, numeric(days[c.key] ?? c.days, c.label, true)])),
        artist_weights: Object.entries(weights).filter(([, w]) => w.selection !== '' && w.selection != null || w.finance !== '' && w.finance != null).map(([key, w]) => ({ key, selection: numeric(w.selection, `${artistLabels[key]}匹配权重`, true), finance: numeric(w.finance, `${artistLabels[key]}回本权重`, true) })),
        rule_actions: actions.map(a => ({ ...a, due_date: a.due_date || null, owner_id: numeric(a.owner_id, '负责人编号', true) })) }
      for (const [key, label, type] of configFields) if (type === 'number') config[key] = numeric(configuration[key], label, true)
      config.rule_version_id = numeric(configuration.rule_version_id, '规则版本编号') ?? null
      config.project_category = configuration.project_category || null
      write('config', { parent_id: configId ? Number(configId) : null, config })
    })
  }
  function saveAssessment(e) {
    e.preventDefault(); run(() => {
      const input = {}
      for (const key of ['as_of', 'show_date', 'gift_cost_in_budget', 'permit_received', 'presale_started', 'headliner', 'venue_level_verified', 'joint_organizer', 'regional_artist']) if (values[key] != null && values[key] !== '') input[key] = values[key]
      for (const key of ['total_cost', 'nonrefundable_spend', 'local_occupancy_cap', 'presale_ratio', 'regional_application_lead_days', 'rule_report_id']) { const n = numeric(values[key], key); if (n !== undefined) input[key] = n }
      input.ticket_source = sourceValue(values.ticket_source || commonSource); input.cost_source = sourceValue(values.cost_source || commonSource); input.gate_source = sourceValue(values.gate_source || commonSource)
      input.tickets = tickets.map(t => ({ name: t.name, price: numeric(t.price, '票价', true), seats: numeric(t.seats, '票档座位数', true), gifts: numeric(t.gifts, '赠票数') ?? 0, sales: Object.fromEntries(Object.keys(scenarioNames).filter(k => t.sales?.[k] !== '' && t.sales?.[k] != null).map(k => [k, numeric(t.sales[k], `${scenarioNames[k]}销量`, true)])) }))
      input.risk_scores = Object.entries(riskScores).filter(([, s]) => s.score !== '' && s.score != null).map(([key, s]) => ({ key, score: numeric(s.score, '维度评分', true), source: getSource(s) }))
      input.artists = artists.map(a => ({ artist_id: numeric(a.artist_id, '艺人编号', true), identity_compliant: a.identity_compliant ?? null, source: getSource(a), metrics: Object.entries(a.scores || Object.fromEntries((a.metrics || []).map(m => [m.key, m]))).filter(([, m]) => m.score !== '' && m.score != null).map(([key, m]) => ({ key, score: numeric(m.score, '艺人评分', true), source: getSource(m), platform: m.platform || a.platform || '', window: m.window || a.window || '', sample_size: numeric(m.sample_size ?? a.sample_size, '样本量') ?? null })) }))
      input.checkpoints = Object.entries(checkpoints).map(([key, c]) => ({ key, completed: c.completed || false, source: getSource(c), note: c.note || '' }))
      input.receipts = receipts.map(r => ({ ...r, amount: numeric(r.amount, '到账金额', true), source: getSource(r) }))
      input.rights = rights.map(r => ({ ...r, quantity: numeric(r.quantity, '权益数量', true), source: getSource(r) }))
      input.clearances = clearances.map(c => ({ ...c, source: getSource(c) }))
      input.cases = cases.map(c => { const row = { ...c, source: getSource(c) }; for (const key of ['scale', 'weighted_price', 'ticket_gross', 'occupancy']) row[key] = numeric(c[key], key) ?? null; return row })
      write('assess', { config_id: Number(configId), inputs: input })
    })
  }
  return <section className="panel product-supplement"><div className="panel-heading"><h3>产品补充 · 票池与风控工作区</h3><span>八模块 · 独立版本</span></div>
    <p>分档票池、风险自检、规则派单、六节点、艺人双权重、三层来源、案例与到账招商。录入真实参数后生成可回放报告。</p>
    {error && <div className="inline-message error" role="alert">{error} <button type="button" className="button button-secondary" onClick={() => load()}>重试加载</button></div>}
    <details><summary>配置财务口径、节点与权重</summary><form onSubmit={saveConfig}><fieldset disabled={busy}><div className="decision-form-grid">
      {configFields.map(([key, label, type]) => <Input key={key} label={`补充${label}`} type={type} required value={Array.isArray(configuration[key]) ? configuration[key].join(',') : configuration[key]} onChange={v => setConfiguration(old => ({ ...old, [key]: v }))} />)}
      <label>税务口径<select aria-label="补充税务口径" value={configuration.tax_mode || 'custom'} onChange={e => setConfiguration(old => ({ ...old, tax_mode: e.target.value, net_ticket_rate: catalog.tax_references?.[e.target.value] ?? '' }))}><option value="custom">自定义（财务确认）</option><option value="simple">简易 · 0.8504</option><option value="general">一般 · 0.8218</option></select></label>
      <label>项目品类<select aria-label="补充项目品类" value={configuration.project_category || ''} onChange={e => setConfiguration(old => ({ ...old, project_category: e.target.value }))}><option value="">待确认</option>{['个唱', '拼盘', '音乐节', '剧院', '文旅演艺', '电竞'].map(c => <option key={c} value={c}>{c}</option>)}</select></label>
      <Input label="补充规则版本编号" type="number" value={configuration.rule_version_id} onChange={v => setConfiguration(old => ({ ...old, rule_version_id: v }))} />
    </div><label className="decision-checkbox"><input type="checkbox" required checked={configuration.finance_confirmed === true} onChange={e => setConfiguration(old => ({ ...old, finance_confirmed: e.target.checked }))} />财务已确认此项目净票房口径</label>
      <div className="decision-form-grid">{catalog.checkpoints?.map(c => <Input key={c.key} label={`${c.label}提前天数`} type="number" value={days[c.key] ?? c.days} onChange={v => setDays(old => ({ ...old, [c.key]: v }))} />)}</div>
      <details><summary>艺人10维双权重（两列分别合计1）</summary>{catalog.artist_dimensions?.map(key => <div className="supplement-weight" key={key}><strong>{artistLabels[key]}</strong><Input label={`${artistLabels[key]}匹配权重`} type="number" max="1" value={weights[key]?.selection} onChange={v => setWeights(old => ({ ...old, [key]: { ...old[key], selection: v } }))} /><Input label={`${artistLabels[key]}回本权重`} type="number" max="1" value={weights[key]?.finance} onChange={v => setWeights(old => ({ ...old, [key]: { ...old[key], finance: v } }))} /></div>)}</details>
      <details><summary>规则条件对应动作与负责人</summary><RecordRows name="规则动作" rows={actions} setRows={setActions} empty={{ rule_key: '', category: '通用', action: '', owner_id: '', due_date: '' }} fields={[[ 'rule_key', '规则键'], ['category', '适用品类', 'text', ['通用', '个唱', '拼盘', '音乐节', '剧院', '文旅演艺', '电竞'].map(c => [c, c])], ['action', '建议动作'], ['owner_id', '负责人编号', 'number'], ['due_date', '截止日期', 'date']]} /></details>
      <p className="role-muted">配置保存为新版本；回退时可选择历史配置。三层来源与已核验凭证由后端校验。</p><button className="button button-secondary" disabled={busy}>保存配置版本</button>
    </fieldset></form></details>
    <form onSubmit={saveAssessment}><fieldset disabled={busy}><div className="decision-form-grid"><label>计算配置<select required aria-label="补充计算配置" value={configId} onChange={e => setConfigId(e.target.value)}><option value="">先保存配置</option>{workspace.configs.map(c => <option key={c.id} value={c.id}>#{c.id} · {c.payload.config.name} · {c.payload.config.effective_date}</option>)}</select></label>
      <Input label="补充测算日期" type="date" required value={values.as_of} onChange={v => setValue('as_of', v)} /><Input label="补充演出日期" type="date" value={values.show_date} onChange={v => setValue('show_date', v)} />
      <Input label="补充总成本（元）" type="number" value={values.total_cost} onChange={v => setValue('total_cost', v)} /><Bool label="预算已含赠票票面成本" value={values.gift_cost_in_budget} onChange={v => setValue('gift_cost_in_budget', v)} /><Input label="关联32条规则报告编号" type="number" value={values.rule_report_id} onChange={v => setValue('rule_report_id', v)} />
    </div><SourceEditor value={commonSource} onChange={setCommonSource} /><p className="role-muted">共同来源用于未单独指定来源的记录；票池、成本和门禁可分别指定。</p>
      {['ticket_source', 'cost_source', 'gate_source'].map((key, i) => <SourceEditor key={key} prefix={['票池来源', '成本来源', '门禁来源'][i]} value={values[key] || commonSource} onChange={v => setValue(key, v)} />)}
      <h4>票池速算 · 每档填写实际参数或有来源的销量假设</h4>{!tickets.length && <p className="role-muted">暂无记录</p>}{tickets.map((t, i) => <div className="supplement-row" key={i}><div className="decision-form-grid">{[['name', '票档名称'], ['price', '票价（元）', 'number'], ['seats', '总座位数', 'number'], ['gifts', '赠票张数', 'number']].map(([key, label, type]) => <Input key={key} label={`票档${i + 1}${label}`} type={type} value={t[key]} onChange={v => setTickets(old => old.map((row, j) => j === i ? { ...row, [key]: v } : row))} />)}{Object.entries(scenarioNames).map(([key, label]) => <Input key={key} label={`票档${i + 1}${label}销量`} type="number" value={t.sales?.[key]} onChange={v => setTickets(old => old.map((row, j) => j === i ? { ...row, sales: { ...row.sales, [key]: v } } : row))} />)}</div><button type="button" className="button button-secondary" onClick={() => setTickets(old => old.filter((_, j) => j !== i))}>移除票档{i + 1}</button></div>)}
      <button type="button" className="button button-secondary" onClick={() => setTickets(old => [...old, { name: '', price: '', seats: '', gifts: '', sales: {} }])}>添加票档</button>
      <details><summary>风险自检 · 五项硬否决与12维评分</summary><div className="decision-form-grid">{[['permit_received', '已取得批文'], ['presale_started', '已启动预售'], ['headliner', '拟安排头牌'], ['venue_level_verified', '已完成场馆级验证'], ['joint_organizer', '已有联合主办'], ['regional_artist', '涉及港澳台艺人']].map(([key, label]) => <Bool key={key} label={label} value={values[key]} onChange={v => setValue(key, v)} />)}
        { [['nonrefundable_spend', '不可逆敞口（元）'], ['local_occupancy_cap', '本地已验证上座率上限（0–1）'], ['presale_ratio', '累计销量比例（0–1）'], ['regional_application_lead_days', '港澳台报批提前期（天）']].map(([key, label]) => <Input key={key} label={label} type="number" value={values[key]} onChange={v => setValue(key, v)} />)}</div>
        {catalog.risk_dimensions?.map(d => <div className="supplement-row" key={d.key}><Input label={`${d.label}评分（0–10）`} type="number" max="10" value={riskScores[d.key]?.score} onChange={v => setRiskScores(old => ({ ...old, [d.key]: { ...old[d.key], score: v } }))} /><SourceEditor prefix={`${d.label}来源`} value={riskScores[d.key]?.source || commonSource} onChange={v => setRiskScores(old => ({ ...old, [d.key]: { ...old[d.key], source: v } }))} /></div>)}</details>
      <details><summary>卡点日历 · 六节点凭证</summary>{catalog.checkpoints?.map(c => <div className="supplement-row" key={c.key}><Bool label={`${c.label}已完成`} value={checkpoints[c.key]?.completed} onChange={v => setCheckpoints(old => ({ ...old, [c.key]: { ...old[c.key], completed: v } }))} /><SourceEditor prefix={`${c.label}材料`} value={checkpoints[c.key]?.source || commonSource} onChange={v => setCheckpoints(old => ({ ...old, [c.key]: { ...old[c.key], source: v } }))} /></div>)}</details>
      <details><summary>艺人评分 · 10维原始分与身份门禁</summary>{artists.map((a, i) => { const change = (k, v) => setArtists(old => old.map((row, j) => i === j ? { ...row, [k]: v } : row)); return <div className="supplement-row" key={i}><div className="decision-form-grid"><Input label={`候选艺人${i + 1}编号`} type="number" value={a.artist_id} onChange={v => change('artist_id', v)} /><Bool label={`候选艺人${i + 1}身份合规`} value={a.identity_compliant} onChange={v => change('identity_compliant', v)} /><Input label={`候选艺人${i + 1}互动平台`} value={a.platform} onChange={v => change('platform', v)} /><Input label={`候选艺人${i + 1}统计时窗`} value={a.window} onChange={v => change('window', v)} /><Input label={`候选艺人${i + 1}样本量`} type="number" value={a.sample_size} onChange={v => change('sample_size', v)} /></div><SourceEditor prefix={`候选艺人${i + 1}身份来源`} value={a.source || commonSource} onChange={v => change('source', v)} />
        {catalog.artist_dimensions?.map(key => { const metrics = a.scores || Object.fromEntries((a.metrics || []).map(m => [m.key, m])); return <div key={key}><Input label={`候选艺人${i + 1}${artistLabels[key]}评分`} type="number" max="10" value={metrics[key]?.score} onChange={v => change('scores', { ...metrics, [key]: { ...metrics[key], score: v } })} /><SourceEditor prefix={`候选艺人${i + 1}${artistLabels[key]}依据`} value={metrics[key]?.source || commonSource} onChange={v => change('scores', { ...metrics, [key]: { ...metrics[key], source: v } })} /></div> })}<button type="button" className="button button-secondary" onClick={() => setArtists(old => old.filter((_, j) => i !== j))}>移除候选艺人{i + 1}</button></div> })}<button type="button" className="button button-secondary" onClick={() => setArtists(old => [...old, { artist_id: '', scores: {} }])}>添加候选艺人</button></details>
      <details><summary>招商权益 · 仅已核验到账现金计佣</summary><RecordRows name="到账记录" rows={receipts} setRows={setReceipts} commonSource={commonSource} empty={{ reference: '', kind: 'cash', amount: '' }} fields={[[ 'reference', '流水编号'], ['kind', '类型', 'text', [['cash', '现金'], ['barter', '实物置换'], ['subsidy', '补贴']]], ['amount', '金额（元）', 'number']]} /><RecordRows name="权益" rows={rights} setRows={setRights} commonSource={commonSource} empty={{ name: '', level: 'S', quantity: '', delivery_date: '', carrier: '', acceptance: '' }} fields={[[ 'name', '名称'], ['level', '等级', 'text', [['S', 'S'], ['A', 'A'], ['B', 'B']]], ['quantity', '数量', 'number'], ['delivery_date', '交付日期', 'date'], ['carrier', '载体'], ['acceptance', '验收标准']]} /></details>
      <details><summary>案例库 · 公开来源与逐首清权</summary><RecordRows name="案例" rows={cases} setRows={setCases} commonSource={commonSource} empty={{ title: '', city: '', show_date: '', category: '', lineup: '', failure_reason: '' }} fields={[[ 'title', '名称'], ['city', '城市'], ['show_date', '日期', 'date'], ['category', '类型'], ['scale', '规模', 'number'], ['lineup', '阵容'], ['price_range', '票价区间'], ['weighted_price', '加权均价', 'number'], ['ticket_gross', '票房', 'number'], ['occupancy', '上座率（0–1）', 'number'], ['public_response', '公开舆情'], ['core_ticket_sellers', '核心带票人'], ['inefficient_artists', '低效艺人依据'], ['failure_reason', '成败原因']]} /><RecordRows name="清权作品" rows={clearances} setRows={setClearances} commonSource={commonSource} empty={{ work: '', gate: 'G1' }} fields={[[ 'work', '作品名称'], ['gate', '清权门禁', 'text', [['G1', 'G1'], ['G2', 'G2'], ['G3', 'G3']]]]} /></details>
      <div className="collab-actions"><button className="button button-primary" disabled={busy || !configId}>{busy ? '正在保存…' : '计算并保存补充报告'}</button></div>
    </fieldset></form>
    <label>历史补充报告<select aria-label="历史补充报告" value={report ? String(report.id) : ''} onChange={e => setSelectedReport(e.target.value)}>{!workspace.assessments.length && <option value="">暂无记录</option>}{workspace.assessments.map(r => <option key={r.id} value={r.id}>#{r.id} · {r.payload.inputs.as_of} · 配置 #{r.payload.config_id}</option>)}</select></label>
    <Result record={report} busy={busy} onDispatch={(assessment_id, key) => write('dispatch', { assessment_id, rule_keys: [key] })} />
    {report && <form onSubmit={e => { e.preventDefault(); run(() => write('verify', { assessment_id: report.id, evidence_ids: ids(review.evidence_ids), note: review.note })) }}><fieldset disabled={busy}><h4>人工签署结论</h4><div className="decision-form-grid"><Input label="补充报告核验材料编号" required value={review.evidence_ids} onChange={v => setReview(old => ({ ...old, evidence_ids: v }))} /><Input label="补充报告签署说明" required value={review.note} onChange={v => setReview(old => ({ ...old, note: v }))} /></div><button className="button button-secondary" disabled={busy || report.payload.result.status !== 'ready_for_review'}>签署补充报告结论</button><p className="role-muted">先解除否决、补齐参数与核验凭证。签署记录独立保存，保留计算原稿。</p>{workspace.reviews?.filter(r => r.payload.assessment_id === report.id).map(r => <p key={r.id}>签署记录 #{r.id} · {r.payload.note} · 签署人 #{r.payload.signed_by}</p>)}</fieldset></form>}
  </section>
}
