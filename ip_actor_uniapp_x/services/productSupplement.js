// Shared form contracts and page state; business calculations remain on the server.
export const ENTRY_SCREENS = ['S25', 'S34', 'S35', 'S43', 'S45', 'S50']
export const READ_ROLES = ['Organizer', 'Investor', 'Brand', 'Government', 'Artist']
export const roleOf = user => user && (user.group_code || user.role) || ''
export const canEnter = (screen, project, user) => ENTRY_SCREENS.includes(screen) && Number(project) > 0 && READ_ROLES.includes(roleOf(user))
const clone = value => JSON.parse(JSON.stringify(value))
const field = (key, label, type = 'text', choices = []) => ({ key, label, type, choices })
const n = (key, label) => field(key, label, 'number')
const b = (key, label) => field(key, label, 'boolean', ['', 'true', 'false'])
const select = (key, label, choices) => field(key, label, 'select', ['', ...choices])
const ids = (key, label) => field(key, label, 'ids')
const sourceFields = [field('source', '来源名称'), field('caliber', '统计口径'), field('statistical_date', '统计日期（YYYY-MM-DD）'), field('version', '来源版本'), select('tier', '来源等级', ['first', 'second', 'third']), select('status', '核验状态', ['pending', 'verified']), ids('evidence_ids', '凭证编号（逗号分隔）'), field('source_url', '来源链接')]
const source = () => ({ source: '', caliber: '', statistical_date: '', version: '', tier: '', status: 'pending', evidence_ids: '', source_url: '' })
const categories = ['个唱', '拼盘', '音乐节', '剧院', '文旅演艺', '电竞']
const withSource = fields => [...fields, ...sourceFields.map(f => ({ ...f, key: `source.${f.key}`, label: `来源 · ${f.label}` }))]
export const COLLECTIONS = {
  tickets: { title: '票档', section: 1, path: 'inputs.tickets', fields: [field('name', '票档名称'), n('price', '票价'), n('seats', '座位数'), n('gifts', '赠票数'), n('sales.conservative', '保守销量'), n('sales.base', '基准销量'), n('sales.optimistic', '乐观销量')] },
  artists: { title: '候选艺人', section: 4, path: 'inputs.artists', fields: withSource([n('artist_id', '真实艺人编号'), b('identity_compliant', '身份合规')]) },
  receipts: { title: '到账记录', section: 6, path: 'inputs.receipts', fields: withSource([field('reference', '到账凭证号'), select('kind', '到账类型', ['cash', 'barter', 'subsidy']), n('amount', '金额')]) },
  rights: { title: '招商权益', section: 6, path: 'inputs.rights', fields: withSource([field('name', '权益名称'), select('level', '权益等级', ['S', 'A', 'B']), n('quantity', '数量'), field('delivery_date', '交付日期（YYYY-MM-DD）'), field('carrier', '交付载体'), field('acceptance', '验收标准')]) },
  clearances: { title: '作品清权', section: 3, path: 'inputs.clearances', fields: withSource([field('work', '作品名称'), select('gate', '清权门禁', ['G1', 'G2', 'G3'])]) },
  cases: { title: '历史案例', section: 5, path: 'inputs.cases', fields: withSource([field('title', '案例名称'), field('city', '城市'), field('show_date', '实际演出日期（YYYY-MM-DD）'), field('category', '演出类型'), n('scale', '规模'), field('lineup', '阵容'), field('price_range', '公布票价范围'), field('public_response', '公开反馈'), field('core_ticket_sellers', '核心售票艺人'), field('inefficient_artists', '低效艺人'), n('weighted_price', '已核验平均成交价'), n('ticket_gross', '已核验票房'), n('occupancy', '已核验上座率（0–1）'), field('failure_reason', '失败原因')]) },
  sources: { title: '补充来源', section: 5, path: 'inputs.sources', fields: sourceFields },
  rule_actions: { title: '规则负责人', section: 7, path: 'config.rule_actions', fields: [field('rule_key', '规则编号'), select('category', '适用类型', ['通用', ...categories]), field('action', '整改动作'), n('owner_id', '负责人账号编号'), field('due_date', '截止日期（YYYY-MM-DD，可空）')] },
}
const labels = { conservative: '保守', base: '基准', optimistic: '乐观', pending_input: '待补齐参数', pending_verification: '待核验', ready_for_review: '待人工签署', vetoed: '已触发否决', requires_plan: '需整改', verified: '已核验', pending: '待核验', overdue: '已逾期', cash: '现金', barter: '置换', subsidy: '补贴', first: '一手凭证', second: '二手凭证', third: '媒体与公开资料', simple: '简易计税', general: '一般计税', custom: '自定义', true: '是', false: '否' }
export const displayValue = value => value === null || value === undefined || value === '' ? '未填写' : labels[String(value)] || String(value)
export const SECTION_TITLES = ['签署配置', '分档三情景', '硬否决与风险', '六节点与清权', '艺人双权重', '来源与案例', '到账与招商', '规则派单与签署']
const get = (obj, path) => path.split('.').reduce((v, k) => v == null ? undefined : v[k], obj)
const set = (obj, path, value) => { const parts = path.split('.'); const key = parts.pop(); let cur = obj; for (let i = 0; i < parts.length; i++) { const p = parts[i]; if (cur[p] == null) cur[p] = /^\d+$/.test(parts[i + 1] || '') ? [] : {}; cur = cur[p] } cur[key] = value }
export const editForm = (form, path, value) => { const result = clone(form); set(result, path, value); return result }
export function newForm(catalog = {}) {
  return { config: { name: '', source: '', project_category: '', effective_date: '', signer: '', rollback_note: '', evidence_ids: '', net_ticket_rate: '', tax_mode: '', finance_confirmed: '', commission_rate: '', exposure_limit: '0.3', closing_sales_floor: '0.6', local_occupancy_margin: '0.1', regional_application_days: '20', checkpoint_days: Object.fromEntries((catalog.checkpoints || []).map(c => [c.key, String(c.days)])), artist_weights: [], rule_version_id: '', rule_actions: [] }, parent_id: '', config_id: '', inputs: { as_of: '', show_date: '', total_cost: '', gift_cost_in_budget: '', nonrefundable_spend: '', presale_ratio: '', permit_received: '', presale_started: '', headliner: '', venue_level_verified: '', local_occupancy_cap: '', joint_organizer: '', regional_artist: '', regional_application_lead_days: '', rule_report_id: '', tickets: [], ticket_source: source(), cost_source: source(), gate_source: source(), risk_scores: (catalog.risk_dimensions || []).map(r => ({ key: r.key, score: '', source: source() })), checkpoints: (catalog.checkpoints || []).map(c => ({ key: c.key, completed: '', note: '', source: source() })), artists: [], receipts: [], rights: [], clearances: [], cases: [], sources: [] }, assessment_id: '', rule_keys: '', evidence_ids: '', note: '' }
}
export function addRow(form, collection, catalog = {}) {
  const definition = COLLECTIONS[collection]; if (!definition) throw new Error('未知记录类型')
  const row = {}; for (const f of definition.fields) set(row, f.key, '')
  if (definition.fields.some(f => f.key.startsWith('source.'))) row.source = source()
  if (collection === 'sources') Object.assign(row, source())
  if (collection === 'artists') row.metrics = (catalog.artist_dimensions || []).map(key => ({ key, score: '', source: source(), platform: '', window: '', sample_size: '' }))
  if (collection === 'tickets') row.gifts = '0'
  const result = clone(form); get(result, definition.path).push(row); return result
}
export function removeRow(form, collection, index) { const result = clone(form); get(result, COLLECTIONS[collection].path).splice(index, 1); return result }
const numericKeys = new Set(['parent_id', 'config_id', 'assessment_id', 'net_ticket_rate', 'commission_rate', 'exposure_limit', 'closing_sales_floor', 'local_occupancy_margin', 'regional_application_days', 'rule_version_id', 'total_cost', 'nonrefundable_spend', 'presale_ratio', 'local_occupancy_cap', 'regional_application_lead_days', 'rule_report_id', 'price', 'seats', 'gifts', 'conservative', 'base', 'optimistic', 'score', 'artist_id', 'sample_size', 'amount', 'quantity', 'scale', 'weighted_price', 'ticket_gross', 'occupancy', 'owner_id', 'selection', 'finance'])
const boolKeys = new Set(['finance_confirmed', 'gift_cost_in_budget', 'permit_received', 'presale_started', 'headliner', 'venue_level_verified', 'joint_organizer', 'regional_artist', 'identity_compliant', 'completed'])
const optional = new Set(['parent_id', 'project_category', 'rule_version_id', 'rule_report_id', 'show_date', 'total_cost', 'gift_cost_in_budget', 'nonrefundable_spend', 'presale_ratio', 'permit_received', 'presale_started', 'headliner', 'venue_level_verified', 'local_occupancy_cap', 'joint_organizer', 'regional_artist', 'regional_application_lead_days', 'identity_compliant', 'sample_size', 'scale', 'weighted_price', 'ticket_gross', 'occupancy', 'due_date'])
export function parseIds(value) { const values = Array.isArray(value) ? value : String(value || '').split(/[,，\s]+/).filter(Boolean); const result = values.map(Number); if (result.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new Error('凭证编号必须为正整数'); return [...new Set(result)] }
function normalized(obj, parent = '') {
  if (Array.isArray(obj)) return obj.map(v => normalized(v, parent))
  if (!obj || typeof obj !== 'object') return obj
  const out = {}
  for (const [key, value] of Object.entries(obj)) {
    const empty = (typeof value === 'string' && value.trim() === '') || value === null || value === undefined
    if (key === 'evidence_ids') { out[key] = parseIds(value); continue }
    if (numericKeys.has(key) || parent === 'checkpoint_days') { if (empty && optional.has(key)) continue; if (empty) throw new Error(`请补齐数值：${key}`); const number = Number(value); if (!Number.isFinite(number) || number < 0) throw new Error(`数值格式错误：${key}`); out[key] = number; continue }
    if (boolKeys.has(key)) { if (empty && optional.has(key)) continue; if (value !== true && value !== false && value !== 'true' && value !== 'false') throw new Error(`请选择是否：${key}`); out[key] = value === true || value === 'true'; continue }
    if (empty && optional.has(key)) continue
    // A wholly blank source is omitted, so the API reports missing inputs instead of invented evidence.
    if (['ticket_source', 'cost_source', 'gate_source'].includes(key) && value && !value.source && !value.caliber && !value.statistical_date && !value.version && !value.tier && !value.source_url && !String(value.evidence_ids || '')) continue
    out[key] = value && typeof value === 'object' ? normalized(value, key) : typeof value === 'string' ? value.trim() : value
  }
  return out
}
export function buildPayload(action, form) {
  if (action === 'config') { const config = normalized(form.config); if (config.finance_confirmed !== true) throw new Error('须由财务确认净票房口径'); if (!config.evidence_ids.length) throw new Error('请填写已核验配置凭证编号'); for (const k of ['name', 'source', 'effective_date', 'signer', 'rollback_note', 'tax_mode']) if (!config[k]) throw new Error('请补齐配置名称、来源、日期、签署人与回滚说明'); return { ...normalized({ parent_id: form.parent_id }), config } }
  if (action === 'assess') { if (!form.inputs.as_of) throw new Error('请填写测算基准日期'); const inputs = clone(form.inputs); inputs.risk_scores = inputs.risk_scores.filter(r => r.score !== ''); inputs.checkpoints = inputs.checkpoints.filter(r => r.completed !== '' || r.source.source); inputs.artists.forEach(a => { a.metrics = a.metrics.filter(m => m.score !== '') }); return normalized({ config_id: form.config_id, inputs }) }
  if (action === 'dispatch') { const rule_keys = [...new Set(String(form.rule_keys || '').split(/[,，\s]+/).filter(Boolean))]; if (!rule_keys.length) throw new Error('请选择命中的派单规则'); return { ...normalized({ assessment_id: form.assessment_id }), rule_keys } }
  if (action === 'verify') { const evidence_ids = parseIds(form.evidence_ids); if (!evidence_ids.length || !form.note.trim()) throw new Error('请填写已核验凭证和签署意见'); return { ...normalized({ assessment_id: form.assessment_id }), evidence_ids, note: form.note.trim() } }
  throw new Error('未知提交操作')
}
const formField = (form, prefix, descriptor) => { const path = prefix ? `${prefix}.${descriptor.key}` : descriptor.key; const value = get(form, path); const text = value == null ? '' : String(value); const optionIndex = Math.max(0, descriptor.choices.indexOf(text)); const options = descriptor.choices.map(v => v === '' ? '请选择' : displayValue(v)); return { ...descriptor, path, value: text, options, optionIndex, display: options[optionIndex] || text } }
export function formSections(form, catalog = {}) {
  const sections = SECTION_TITLES.map((title, index) => ({ title, index, fields: [], groups: [], collections: [] }))
  const append = (index, prefix, fields) => sections[index].fields.push(...fields.map(f => formField(form, prefix, f)))
  append(0, 'config', [field('name', '配置名称'), field('source', '配置来源'), select('project_category', '项目类型', categories), field('effective_date', '生效日期（YYYY-MM-DD）'), field('signer', '签署人'), field('rollback_note', '回滚说明'), ids('evidence_ids', '已核验配置凭证编号'), select('tax_mode', '税务模式', ['simple', 'general', 'custom']), n('net_ticket_rate', '财务确认净票房系数（0–1）'), b('finance_confirmed', '财务已确认口径'), n('commission_rate', '招商佣金率（0–1）'), n('exposure_limit', '敞口上限（0–1）'), n('closing_sales_floor', '尾盘销量下限（0–1）'), n('local_occupancy_margin', '本地上座率裕量（0–1）'), n('regional_application_days', '跨区域申请提前天数')])
  sections[0].fields.push(formField(form, '', n('parent_id', '父配置编号（新建可空）')))
  append(1, 'inputs', [field('as_of', '测算基准日期（YYYY-MM-DD）'), field('show_date', '演出日期（YYYY-MM-DD）'), n('total_cost', '总成本'), b('gift_cost_in_budget', '赠票票面成本已计入预算')])
  append(2, 'inputs', [n('nonrefundable_spend', '不可逆支出'), n('presale_ratio', '预售比例（0–1）'), b('permit_received', '已取得许可'), b('presale_started', '已开始预售'), b('headliner', '是否头部艺人'), b('venue_level_verified', '场馆等级已核验'), n('local_occupancy_cap', '本地上座率上限（0–1）'), b('joint_organizer', '已有联合主办'), b('regional_artist', '含跨区域艺人'), n('regional_application_lead_days', '跨区域申请提前天数')])
  append(7, 'config', [n('rule_version_id', '真实规则版本编号')]); append(7, 'inputs', [n('rule_report_id', '已核验32条规则报告编号')])
  for (const [prefix, index, title] of [['inputs.ticket_source', 1, '票档来源'], ['inputs.cost_source', 1, '成本来源'], ['inputs.gate_source', 2, '门禁依据']]) sections[index].groups.push({ title, fields: sourceFields.map(f => formField(form, prefix, f)) })
  ;(catalog.risk_dimensions || []).forEach((r, i) => sections[2].groups.push({ title: r.label, fields: withSource([n('score', '风险分值（0–10）')]).map(f => formField(form, `inputs.risk_scores.${i}`, f)) }))
  ;(catalog.checkpoints || []).forEach((c, i) => { append(0, 'config', [n(`checkpoint_days.${c.key}`, `${c.label}提前天数`)]); sections[3].groups.push({ title: c.label, fields: withSource([b('completed', '节点已完成'), field('note', '节点备注')]).map(f => formField(form, `inputs.checkpoints.${i}`, f)) }) })
  form.config.artist_weights.forEach((w, i) => sections[4].groups.push({ title: `权重 · ${w.key}`, fields: [n('selection', '选人权重（0–1）'), n('finance', '财务权重（0–1）')].map(f => formField(form, `config.artist_weights.${i}`, f)) }))
  for (const [key, collection] of Object.entries(COLLECTIONS)) sections[collection.section].collections.push({ key, title: collection.title, rows: get(form, collection.path).map((row, i) => ({ index: i, title: `${collection.title} ${i + 1}`, fields: collection.fields.map(f => formField(form, `${collection.path}.${i}`, f)), groups: key === 'artists' ? row.metrics.map((m, j) => ({ title: m.key, fields: withSource([n('score', '指标分值（0–10）'), field('platform', '统计平台'), field('window', '统计时窗'), n('sample_size', '样本数')]).map(f => formField(form, `${collection.path}.${i}.metrics.${j}`, f)) })) : [] })) })
  return sections
}
// Translate server results recursively, with no client-side financial arithmetic.
const resultLabels = { status: '状态', finance: '财务测算', risk: '风险', scenarios: '三情景', gross: '票面收入', net: '净票房', profit: '利润', sold: '销量', weighted_price: '加权票价', sponsorship_gap: '招商缺口', pure_breakeven: '纯票房保本比例', missing_fields: '待补字段', vetoes: '硬否决', plans: '整改项', checkpoints: '六节点', sponsorship: '到账招商', received_cash: '已核验现金到账', commission: '佣金', excluded_amount: '未计入金额', artists: '艺人评估', selection_score: '选人分值', finance_score: '财务分值', selection_rank: '选人排序', finance_rank: '财务排序', rule_hits: '命中规则', rules: '规则', footnotes: '来源说明', source: '来源', source_url: '来源链接', caliber: '统计口径', statistical_date: '统计日期', version: '版本', formula_version: '公式版本', formula: '测算公式', date: '日期', label: '名称', signed_by: '签署账号', note: '签署意见', evidence_ids: '凭证编号', id: '记录编号' }
export function resultLines(value, prefix = '', depth = 0) {
  if (depth > 12) return []
  if (value === null || value === undefined || value === '') return [{ label: prefix, value: '未填写' }]
  if (typeof value !== 'object') return [{ label: prefix, value: displayValue(value) }]
  return Object.entries(value).flatMap(([key, v]) => resultLines(v, `${prefix}${prefix ? ' / ' : ''}${Array.isArray(value) ? Number(key) + 1 : resultLabels[key] || key}`, depth + 1))
}
export function scopeOf(storage, project) { const user = storage.get('starhub-user') || {}, tenant = storage.get('starhub-tenant') || {}; const token = storage.get('starhub-token'); return { key: `starhub-supplement:${tenant.id || 0}:${user.id || 0}:${Number(project)}:${roleOf(user)}`, token, role: roleOf(user), valid: !!(token && user.id && tenant.id && Number(project) > 0), project: Number(project) } }
export function createSupplementSession({ storage, request, publish, projectId }) {
  let state = { loadState: 'loading', message: '', busy: false, visibility: '', sections: [], section: 0, configs: [], assessments: [], reviews: [], result: [], form: newForm(), selectedConfig: '', selectedAssessment: '', ruleChoices: [] }
  let scope, epoch = 0, disposed = false, pending = {}, workspace = {}, saving = false
  const send = patch => { state = { ...state, ...patch }; if (!disposed) publish(clone(state)) }
  const current = () => scopeOf(storage, typeof projectId === 'function' ? projectId() : projectId)
  const same = (captured, version) => !disposed && version === epoch && current().key === captured.key && current().token === captured.token
  const redraw = () => send({ sections: formSections(state.form, workspace.catalog), selectedConfig: String(state.form.config_id || ''), selectedAssessment: String(state.form.assessment_id || '') })
  const remember = () => { if (scope && state.visibility === 'internal' && same(scope, epoch)) storage.set(scope.key, { form: state.form, pending }) }
  const clearPrivate = () => { if (scope) storage.remove(scope.key); pending = {}; workspace = {}; send({ visibility: '', configs: [], assessments: [], reviews: [], result: [], actionResult: [], configPreview: [], canVerify: false, sections: [], form: newForm(), ruleChoices: [], selectedConfig: '', selectedAssessment: '', busy: false }) }
  const session = {
    snapshot: () => clone(state),
    async load() {
      const captured = current(), version = ++epoch; scope = captured; workspace = {}; pending = {}; send({ loadState: 'loading', message: '', visibility: '', sections: [], result: [], actionResult: [], configPreview: [], canVerify: false, selectedConfig: '', selectedAssessment: '', configs: [], assessments: [], reviews: [], ruleChoices: [], form: newForm(), busy: false })
      if (!captured.valid) { send({ loadState: 'denied', message: '请先登录、选择客户空间与项目' }); return }
      try {
        const data = await request(`/projects/${captured.project}/supplement`)
        if (!same(captured, version)) return
        if (!data || !['internal', 'external'].includes(data.visibility)) throw new Error('返回数据不完整')
        workspace = data
        let form = newForm(data.catalog)
        // Only the authenticated internal response unlocks local private drafts.
        if (data.visibility === 'internal') { const saved = storage.get(captured.key); if (saved && saved.form) { form = saved.form; pending = saved.pending || {} } }
        else storage.remove(captured.key)
        const configs = (data.visibility === 'internal' ? data.configs || [] : []).map(r => ({ id: r.id, title: `${r.id} · ${r.payload.config.name}` }))
        const assessments = (data.assessments || []).map(r => ({ id: r.id, title: `测算记录 ${r.id}` }))
        if (!configs.some(r => String(r.id) === String(form.config_id))) form.config_id = configs.length ? String(configs[0].id) : ''
        if (!assessments.some(r => String(r.id) === String(form.assessment_id))) form.assessment_id = assessments.length ? String(assessments[0].id) : ''
        send({ visibility: data.visibility, loadState: 'ready', form, configs, assessments, reviews: data.visibility === 'internal' ? (data.reviews || []).flatMap(r => resultLines(r.payload, `签署 ${r.id}`)) : [], message: '' })
        if (data.visibility === 'internal') redraw()
        session.selectAssessment(form.assessment_id)
      } catch (error) {
        const expired = !disposed && version === epoch && error.statusCode === 401 && !current().token
        if (!same(captured, version) && !expired) return
        if ([401, 403].includes(error.statusCode)) { clearPrivate(); send({ loadState: 'denied', message: error.statusCode === 403 ? '缺少本项目查看权限，请联系管理员授权' : '登录已失效，请重新登录' }) }
        else send({ loadState: 'error', message: '加载失败，请重试' })
      }
    },
    show() { const now = current(); if (!scope || now.key !== scope.key || now.token !== scope.token) return session.load() },
    section(index) { send({ section: Number(index) }) },
    edit(path, value) { if (state.visibility !== 'internal' || state.busy || !same(scope, epoch)) return; state.form = editForm(state.form, path.replace(/^\./, ''), value); remember(); redraw() },
    add(collection) { if (state.visibility !== 'internal' || state.busy || !same(scope, epoch)) return; state.form = addRow(state.form, collection, workspace.catalog); remember(); redraw() },
    remove(collection, index) { if (state.visibility !== 'internal' || state.busy || !same(scope, epoch)) return; state.form = removeRow(state.form, collection, Number(index)); remember(); redraw() },
    weights() { if (state.visibility !== 'internal' || state.busy || !same(scope, epoch)) return; state.form.config.artist_weights = state.form.config.artist_weights.length ? [] : (workspace.catalog.artist_dimensions || []).map(key => ({ key, selection: '', finance: '' })); remember(); redraw() },
    selectConfig(id) { if (!scope || !same(scope, epoch) || state.visibility !== 'internal' || state.busy) return; session.edit('config_id', String(id)); const row = (workspace.configs || []).find(r => String(r.id) === String(id)); if (row) send({ configPreview: resultLines(row.payload.config) }) },
    copyConfig(id) { if (state.visibility !== 'internal' || state.busy || !same(scope, epoch)) return; const row = (workspace.configs || []).find(r => String(r.id) === String(id)); if (!row) return; state.form.config = clone(row.payload.config); state.form.config.evidence_ids = row.payload.config.evidence_ids.join(','); state.form.parent_id = String(id); remember(); redraw() },
    selectAssessment(id) {
      if (!scope || !same(scope, epoch)) return
      const row = (workspace.assessments || []).find(r => String(r.id) === String(id))
      state.form.assessment_id = String(id || '')
      const hits = row && state.visibility === 'internal' ? (row.payload.result.rule_hits || (row.payload.result.rules || {}).hits || []) : []
      send({ selectedAssessment: String(id || ''), result: row ? resultLines(state.visibility === 'internal' ? row.payload.result : { checkpoints: row.checkpoints, footnotes: row.footnotes, formula_version: row.formula_version }) : [], ruleChoices: hits.map(r => ({ key: r.key, title: `${r.key} · ${r.label || r.action || ''}` })), canVerify: !!(row && state.visibility === 'internal' && row.payload.result.status === 'ready_for_review'), form: state.form })
      remember()
    },
    async submit(action) {
      if (saving || state.busy || state.visibility !== 'internal') return
      if (!same(scope, epoch)) return session.load()
      let body
      try { body = buildPayload(action, state.form); if (action === 'verify' && !state.canVerify) throw new Error('须补齐参数、解除否决并核验凭证后签署') } catch (error) { send({ message: error.message }); return }
      const captured = scope, version = epoch, fingerprint = JSON.stringify(body)
      if (!pending[action] || pending[action].fingerprint !== fingerprint) pending[action] = { fingerprint, key: `mp-supplement-${Date.now()}-${Math.random().toString(36).slice(2)}` }
      body.request_key = pending[action].key; remember(); saving = true; send({ busy: true, message: '' })
      try {
        const result = await request(`/projects/${captured.project}/supplement/${action}`, 'POST', body)
        if (!same(captured, version)) return
        delete pending[action]
        if (action === 'config') state.form.config_id = String(result.id)
        if (action === 'assess') state.form.assessment_id = String(result.id)
        remember(); await session.load(); if (same(captured, epoch) && state.visibility === 'internal') send({ message: '保存成功', actionResult: action === 'dispatch' ? resultLines(result, '已创建待办') : [] })
      } catch (error) {
        const expired = !disposed && version === epoch && error.statusCode === 401 && !current().token
        if (!same(captured, version) && !expired) return
        if ([401, 403].includes(error.statusCode)) { clearPrivate(); send({ loadState: 'denied', message: '缺少本项目操作权限或登录已失效，请重新登录或联系管理员' }) }
        else send({ message: error.message || '提交失败，请重试' })
      } finally { saving = false; if (same(captured, epoch)) send({ busy: false }) }
    },
    dispose() { disposed = true; ++epoch },
  }
  return session
}
