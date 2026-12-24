export const brandMatchGoals = ['城市触达','现场体验','销售线索']
export const brandMatchAudience = [['city','目标客群城市'],['age','目标年龄'],['preference','消费偏好']]
export function brandMatchDraftKey(user,tenant) {
  return 'ruiyin:brand-match:' + user + ':' + tenant
}
export function brandMatchDraft(value) {
  return {goals:brandMatchGoals.filter(goal=>Array.isArray(value?.goals)&&value.goals.includes(goal)),
    audience:Object.fromEntries(brandMatchAudience.map(([key])=>[key,String(value?.audience?.[key] || '').trim().slice(0,120)])),
    filters:{budget:String(value?.filters?.budget ?? ''), type:String(value?.filters?.type || ''),
      start:String(value?.filters?.start || ''),end:String(value?.filters?.end || ''),includeUnquoted:!!value?.filters?.includeUnquoted}}
}
export const brandLinks = [
  ['BR02','合作候选'], ['BR03','品牌需求草稿'], ['BR04','品牌需求已发送'], ['BR07','品牌合作指引'],
  ['BR08','品牌受众匹配'], ['BR09','客群画像与样本'], ['BR06','权益估值'], ['BR10','现金与实物拆分'], ['BR11','权益交付复盘'],
]
export const brandAmounts = [
  ['cash_investment','现金投入（元）'], ['in_kind_investment','实物计价（元）'], ['onsite_exposures','现场曝光（次）'],
  ['media_exposures','传播曝光（次）'], ['onsite_cpm','现场 CPM（元）'], ['media_cpm','传播 CPM（元）'],
  ['rights_value','其他权益价值（元）'], ['actual_sales_profit','实际销售贡献利润（元）'],
]
export const brandNotes = [['valuation_source','估值、曝光与 CPM 依据'], ['deliverables','交付范围及验收依据'],
  ['sales_source','实际销售授权来源'], ['attribution_period','归因区间与方法'], ['review_summary','复盘摘要']]
export const rightsTypes = ['冠名','现场','内容','门票']
export const settlementOptions = ['接受','补交','异议']
export const checklistFields = [['name','交付项'],['placement','交付位置'],['quantity','数量'],['frequency','次数'],['delivery_date','交付日期']]
export function rightsChecklist(items = []) {
  return items.map((item, index) => {
    const name = String(item.name || '').trim()
    const day = String(item.delivery_date || '')
    const quantity = Number(item.quantity), frequency = Number(item.frequency)
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        ![quantity, frequency].every(n => Number.isSafeInteger(n) && n > 0)) {
      throw new Error('请补齐第 '+(index+1)+' 项的名称、正整数数量和次数及交付日期。')
    }
    return { name, placement: String(item.placement || '').trim(), quantity, frequency, delivery_date: day }
  })
}
export function rightsProgress(rights = []) {
  return {total: rights.length, accepted: rights.filter(row => row.status === 'accepted').length,
    submitted: rights.filter(row => row.status === 'submitted').length,
    needsMore: rights.filter(row => row.status === 'needs_more').length,
    disputed: rights.filter(row => row.status === 'disputed').length}
}
export function mergeBrandCandidates(discovery = [], projects = []) {
  const rows = new Map(discovery.map(project => [project.id, {...project, can_collaborate:false}]))
  for (const project of projects) rows.set(project.id, {...rows.get(project.id), ...project, can_collaborate:true})
  return [...rows.values()]
}
export const brandInterestStates = {pending:'待审核', approved:'已批准', declined:'未通过'}

export function filterBrandCandidates(rows, query, filters = {}) {
  const { budget = '', type = '', start = '', end = '', includeUnquoted = false } = filters
  const budgetSet = String(budget).trim() !== ''
  const cap = Number(budget)
  return brandCandidates(rows, query).filter(row => {
    const day = String(row.schedule || '').slice(0, 10)
    if ((start || end) && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || (start && day < start) || (end && day > end))) return false
    const rights = (row.rights || []).filter(right => !type || right.rights_type === type)
    const advertised = !type || (row.rights_types || []).includes(type)
    if (!budgetSet) return advertised || rights.length > 0
    if (!Number.isFinite(cap) || cap < 0) return false
    const quoted = rights.filter(right => typeof right.amount === 'number' && right.amount >= 0)
    return quoted.some(right => right.amount <= cap) ||
      (includeUnquoted && (advertised || rights.length > 0) && (!quoted.length || quoted.length < rights.length))
  })
}
export const brandRecords = (rows, projectId, kind) => (rows || []).filter(
  row => row.project_id === Number(projectId) && row.kind === kind)
export const brandCandidates = (rows, query) => (rows || []).filter(row => !query.trim()
  || [row.name,row.city,row.artist_name].some(value=>String(value || '').toLowerCase().includes(query.trim().toLowerCase())))
export function sponsorshipPayload(form) {
  const result = Object.fromEntries(brandNotes.map(([key])=>[key,String(form[key] || '').trim()]))
  if (form.settlement_recommendation) result.settlement_recommendation=form.settlement_recommendation
  for (const [key,label] of brandAmounts) {
    if (!String(form[key] ?? '').trim()) continue
    const value=Number(form[key])
    if (!Number.isFinite(value) || value<0) throw new Error(label+'必须为非负数字')
    result[key]=value
  }
  if (String(form.evidence_ids || '').trim()) {
    const ids=String(form.evidence_ids).split(/[,，]/).map(Number)
    if(ids.some(id=>!Number.isSafeInteger(id) || id<1)) throw new Error('请填写有效的证明材料编号')
    result.evidence_ids=[...new Set(ids)]
  }
  return result
}
