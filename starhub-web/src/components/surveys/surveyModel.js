export const questionTypes = {
  single: '单选', multiple: '多选', short_text: '短文本', long_text: '长文本', number: '数字', rating: '评分',
}
export const newId = () => crypto.randomUUID()
export const emptyConfig = () => ({
  title: '', description: '', end_message: '感谢您的填写。', project_id: null,
  phone_mode: 'sms', phone_limit: 1, start_at: null, end_at: null, questions: [],
})
export const createQuestion = type => ({
  id: newId(), type, title: '', description: '', required: true,
  options: ['single', 'multiple'].includes(type) ? [{ id: newId(), label: '' }, { id: newId(), label: '' }] : [],
  min_select: null, max_select: null, max_length: 2000,
  min_value: type === 'rating' ? 1 : null, max_value: type === 'rating' ? 5 : null,
  integer_only: type === 'rating', unit: '',
})
export const duplicateQuestion = q => ({
  ...q, id: newId(), options: (q.options || []).map(o => ({ ...o, id: newId() })),
})
export const moveItem = (items, index, direction) => {
  const target = index + direction
  if (target < 0 || target >= items.length) return items
  const copy = [...items]
  ;[copy[index], copy[target]] = [copy[target], copy[index]]
  return copy
}
const present = value => value !== null && value !== undefined && value !== ''
export const validateConfig = (config, smsConfigured) => {
  const errors = []
  if (!config.title?.trim() || config.title.trim().length > 200) errors.push('请填写不超过 200 字的问卷标题。')
  if (!Number.isInteger(config.phone_limit) || config.phone_limit < 1 || config.phone_limit > 100) errors.push('每手机号总次数必须为 1 到 100 的整数。')
  if (!['sms', 'self'].includes(config.phone_mode)) errors.push('请选择有效身份方式。')
  if (config.phone_mode === 'sms' && !smsConfigured) errors.push('短信服务未配置，无法发布短信验证问卷。')
  if (config.start_at && config.end_at && new Date(config.end_at) <= new Date(config.start_at)) errors.push('收集结束时间必须晚于开始时间。')
  if (!config.questions?.length) errors.push('请至少添加一道题目。')
  const ids = new Set()
  for (const [index, q] of (config.questions || []).entries()) {
    const prefix = `第 ${index + 1} 题：`
    if (!q.id || ids.has(q.id)) errors.push(prefix + '题目编号重复或缺失。')
    ids.add(q.id)
    if (!q.title?.trim()) errors.push(prefix + '请填写题目标题。')
    if (!questionTypes[q.type]) errors.push(prefix + '题型不支持。')
    if (['single', 'multiple'].includes(q.type)) {
      const options = q.options || []
      if (options.length < 2 || options.some(o => !o.label?.trim())) errors.push(prefix + '至少需要两个非空选项。')
      if (new Set(options.map(o => o.label.trim())).size !== options.length
        || new Set(options.map(o => o.id)).size !== options.length) errors.push(prefix + '选项不能重复。')
      if (q.type === 'multiple') {
        const min = q.min_select ?? 0
        const max = q.max_select ?? options.length
        if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < 1 || min > max || max > options.length) errors.push(prefix + '选择数量范围无效。')
      }
    }
    if (['short_text', 'long_text'].includes(q.type) && (!Number.isInteger(q.max_length) || q.max_length < 1 || q.max_length > 10000)) errors.push(prefix + '文本最大长度必须为 1 到 10000 的整数。')
    if (['number', 'rating'].includes(q.type)) {
      if ((present(q.min_value) && !Number.isFinite(q.min_value)) || (present(q.max_value) && !Number.isFinite(q.max_value))
        || (present(q.min_value) && present(q.max_value) && q.min_value > q.max_value)) errors.push(prefix + '数字范围无效。')
      if (q.type === 'rating' && (!Number.isInteger(q.min_value ?? 1) || !Number.isInteger(q.max_value ?? 5)
        || (q.min_value ?? 1) < 0 || (q.max_value ?? 5) > 10 || (q.min_value ?? 1) >= (q.max_value ?? 5))) errors.push(prefix + '评分范围必须为 0 到 10 的递增整数。')
    }
  }
  return errors
}
export const validateAnswers = (questions, answers) => {
  const errors = {}
  for (const q of questions) {
    const a = answers[q.id]
    const empty = !present(a) || (typeof a === 'string' && !a.trim()) || (Array.isArray(a) && !a.length)
    if (empty) { if (q.required) errors[q.id] = '请填写此必填题。'; continue }
    if (q.type === 'single' && !q.options.some(o => o.id === a)) errors[q.id] = '请选择有效选项。'
    if (q.type === 'multiple') {
      if (!Array.isArray(a) || a.some(id => !q.options.some(o => o.id === id)) || new Set(a).size !== a.length
        || a.length < (q.min_select ?? 0) || a.length > (q.max_select ?? q.options.length)) errors[q.id] = '请按要求选择选项数量。'
    }
    if (['short_text', 'long_text'].includes(q.type) && (typeof a !== 'string' || a.length > q.max_length)) errors[q.id] = `请填写不超过 ${q.max_length} 字的文本。`
    if (['number', 'rating'].includes(q.type) && (typeof a !== 'number' || !Number.isFinite(a)
      || ((q.integer_only || q.type === 'rating') && !Number.isInteger(a))
      || (present(q.min_value) && a < q.min_value) || (present(q.max_value) && a > q.max_value))) errors[q.id] = '请填写范围内的有效数字。'
  }
  return errors
}
export const migrateAnswers = (oldQuestions, questions, answers) => {
  const result = {}
  for (const q of questions) {
    const old = oldQuestions.find(item => item.id === q.id)
    if (!old || old.type !== q.type || !present(answers[q.id])) continue
    const answer = q.type === 'multiple' ? answers[q.id].filter(id => q.options.some(o => o.id === id)) : answers[q.id]
    if (!validateAnswers([{ ...q, required: false }], { [q.id]: answer })[q.id]) result[q.id] = answer
  }
  return result
}
const pick = (object, keys) => Object.fromEntries(keys.filter(key => object[key] !== undefined).map(key => [key, object[key]]))
export const normalizeConfig = config => ({
  ...pick(config, ['title', 'description', 'end_message', 'project_id', 'phone_mode', 'phone_limit', 'start_at', 'end_at']),
  title: config.title.trim(),
  questions: config.questions.map(q => ({
    ...pick(q, ['id', 'type', 'title', 'description', 'required', 'min_select', 'max_select', 'max_length', 'min_value', 'max_value', 'integer_only', 'unit']),
    title: q.title.trim(), options: (q.options || []).map(o => ({ id: o.id, label: o.label.trim() })),
  })),
})
export const responseData = response => {
  if (response?.data?.code !== 0 || response.data.data == null) throw new Error('服务返回格式异常，请重试。')
  return response.data.data
}
export const errorMessage = (error, fallback = '请求未完成，请重试。') => {
  if (error?.userMessage) return error.userMessage
  const detail = error?.response?.data?.detail
  return typeof detail === 'string' ? detail : error?.message || fallback
}
export const toBeijingInput = value => value ? new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(value)).replace(' ', 'T') : ''
export const fromBeijingInput = value => value ? `${value}:00+08:00` : null
export const formatTime = value => value ? new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) : '未设置'
