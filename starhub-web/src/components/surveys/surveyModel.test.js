import { expect, it } from 'vitest'
const model = await import('./surveyModel').catch(() => ({}))
const config = () => ({ title: 'Survey', phone_mode: 'self', phone_limit: 1, questions: [
  { id: 'q1', title: 'Choose', type: 'single', required: true, options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
] })

it('creates all six question types and duplicates with new question and option IDs', () => {
  expect(model.createQuestion).toBeTypeOf('function')
  for (const type of ['single', 'multiple', 'short_text', 'long_text', 'number', 'rating']) {
    expect(model.createQuestion(type)).toMatchObject({ type, id: expect.any(String) })
  }
  const q = config().questions[0]
  const copy = model.duplicateQuestion(q)
  expect(copy.id).not.toBe(q.id)
  expect(copy.options.map(o => o.id)).not.toEqual(q.options.map(o => o.id))
  expect(copy.options.map(o => o.label)).toEqual(['A', 'B'])
  expect(model.moveItem([q, copy], 1, -1).map(q => q.id)).toEqual([copy.id, q.id])
})

it('validates configuration before publication including unavailable SMS and schedule', () => {
  expect(model.validateConfig).toBeTypeOf('function')
  expect(model.validateConfig(config(), false)).toEqual([])
  expect(model.validateConfig({ ...config(), phone_mode: 'sms' }, false).join()).toMatch(/短信/)
  expect(model.validateConfig({ ...config(), title: '', phone_limit: 0 }, true).join()).toMatch(/标题/)
  expect(model.validateConfig({ ...config(), start_at: '2026-12-02', end_at: '2026-12-01' }, true).join()).toMatch(/结束/)
  const q = config().questions[0]
  expect(model.validateConfig({ ...config(), questions: [{ ...q, options: [{ id: 'a', label: ' A ' }, { id: 'b', label: 'A' }] }] }, true).join()).toMatch(/重复/)
  expect(model.validateConfig({ ...config(), questions: [{ ...q, type: 'multiple', min_select: 3, max_select: 1 }] }, true).join()).toMatch(/选择/)
  expect(model.validateConfig({ ...config(), questions: [{ ...q, type: 'number', min_value: 10, max_value: 1 }] }, true).join()).toMatch(/范围/)
})

it('validates answers for each type without treating optional zero as empty', () => {
  expect(model.validateAnswers).toBeTypeOf('function')
  const questions = [
    { ...config().questions[0], type: 'multiple', min_select: 1, max_select: 1 },
    { id: 'text', title: 'Text', type: 'short_text', required: true, max_length: 3 },
    { id: 'num', title: 'Number', type: 'number', required: true, integer_only: true, min_value: 0, max_value: 10 },
    { id: 'rate', title: 'Rating', type: 'rating', required: false, min_value: 1, max_value: 5 },
  ]
  expect(model.validateAnswers(questions, { q1: ['a'], text: 'abc', num: 0 })).toEqual({})
  expect(Object.keys(model.validateAnswers(questions, { q1: ['a', 'b'], text: 'abcd', num: 1.5, rate: 6 }))).toEqual(['q1', 'text', 'num', 'rate'])
})

it('migrates only compatible stable-id answers between published versions', () => {
  expect(model.migrateAnswers).toBeTypeOf('function')
  const old = config().questions
  const next = [{ ...old[0], options: [{ id: 'b', label: 'B' }, { id: 'c', label: 'C' }] }]
  expect(model.migrateAnswers(old, next, { q1: 'a', removed: 'value' })).toEqual({})
  expect(model.migrateAnswers(old, next, { q1: 'b' })).toEqual({ q1: 'b' })
  expect(model.migrateAnswers(old, [{ ...next[0], type: 'number' }], { q1: 'b' })).toEqual({})
})

it('validates the actual strict schema bounds before a publication request', () => {
  expect(model.validateConfig({ ...config(), phone_limit: 101 }, true).join()).toMatch(/次数/)
  expect(model.validateConfig({ ...config(), title: 'x'.repeat(201) }, true).join()).toMatch(/标题/)
  expect(model.validateConfig({ ...config(), questions: [{ id: 'r', type: 'rating', title: 'Rating', min_value: 1, max_value: 11 }] }, true).join()).toMatch(/评分/)
  expect(model.validateConfig({ ...config(), questions: [{ id: 't', type: 'long_text', title: 'Text', max_length: 10001 }] }, true).join()).toMatch(/长度/)
})

it('serializes only approved schema fields and converts Beijing schedule values', () => {
  expect(model.normalizeConfig({ ...config(), internal: 'not permitted', questions: [
    { ...config().questions[0], ui_expanded: true, options: [{ id: 'a', label: ' A ', color: 'red' }, { id: 'b', label: 'B' }] },
  ] })).toEqual(expect.not.objectContaining({ internal: expect.anything() }))
  const clean = model.normalizeConfig({ ...config(), questions: [{ ...config().questions[0], ui_expanded: true }] })
  expect(clean.questions[0]).not.toHaveProperty('ui_expanded')
  expect(model.fromBeijingInput('2026-11-25T09:00')).toBe('2026-11-25T09:00:00+08:00')
  expect(model.toBeijingInput('2026-11-25T01:00:00Z')).toBe('2026-11-25T09:00')
})
