import { afterEach, expect, it, vi } from 'vitest'
import axios from 'axios'

const api = await import('./surveyApi').catch(() => ({}))
afterEach(() => { localStorage.clear(); vi.restoreAllMocks() })

it('exports the complete canonical API', () => {
  for (const name of ['listSurveys', 'createSurvey', 'getSurvey', 'saveSurvey', 'publishSurvey',
    'changeSurveyState', 'copySurvey', 'listSurveySubmissions', 'getSurveyStats', 'exportSurvey',
    'invalidateSurveySubmission', 'getPublicSurvey', 'identifySurveyPhone', 'createSurveyPhoneChallenge',
    'verifySurveyPhone', 'submitSurvey', 'getSurveyReceipt']) expect(api[name], name).toBeTypeOf('function')
})

it('uses current authenticated headers, canonical bodies and wrapped axios responses', async () => {
  expect(api.listSurveys).toBeTypeOf('function')
  const requests = []
  const adapter = async config => {
    requests.push(config)
    return { data: { code: 0, data: { items: [] } }, status: 200, headers: {}, config }
  }
  vi.spyOn(axios, 'request')
  // Exercise real axios serialization through a temporary default adapter.
  const previous = axios.defaults.adapter
  axios.defaults.adapter = adapter
  try {
    // Dedicated clients accept an adapter through their defaults, not shared API interceptors.
    api.surveyManagerClient.defaults.adapter = adapter
    localStorage.setItem('starhub-token', 'manager')
    localStorage.setItem('starhub-tenant', '{"id":9}')
    expect((await api.listSurveys()).data).toEqual({ code: 0, data: { items: [] } })
    await api.createSurvey({ title: 'Title' })
    await api.getSurvey(2)
    await api.saveSurvey(2, { revision: 3, config: { title: 'Changed' } })
    await api.publishSurvey(2, { revision: 4 })
    await api.changeSurveyState(2, { revision: 5, action: 'pause' })
    await api.copySurvey(2)
    const filters = { version: 2, status: 'invalid', start_at: '2026-11-01', end_at: '2026-12-01' }
    await api.listSurveySubmissions(2, filters)
    await api.getSurveyStats(2, filters)
    await api.exportSurvey(2, { ...filters, format: 'xlsx' })
    await api.invalidateSurveySubmission(2, 8, { status: 'invalid', reason: 'Duplicate' })
    expect(requests.map(r => r.url)).toEqual(['/surveys', '/surveys', '/surveys/2', '/surveys/2',
      '/surveys/2/publish', '/surveys/2/state', '/surveys/2/copy', '/surveys/2/submissions',
      '/surveys/2/stats', '/surveys/2/export', '/surveys/2/submissions/8'])
    requests.forEach(r => expect(r.headers.toJSON()).toMatchObject({ Authorization: 'Bearer manager', 'X-Tenant-Id': '9' }))
    expect(JSON.parse(requests[3].data)).toEqual({ revision: 3, config: { title: 'Changed' } })
    expect(requests[9]).toMatchObject({ params: { ...filters, format: 'xlsx' }, responseType: 'blob' })
    localStorage.setItem('starhub-token', 'switched')
    localStorage.setItem('starhub-tenant', 'invalid')
    await api.listSurveys()
    expect(requests.at(-1).headers.Authorization).toBe('Bearer switched')
    expect(requests.at(-1).headers['X-Tenant-Id']).toBeUndefined()
  } finally { axios.defaults.adapter = previous }
})

it('never sends manager tokens or tenant headers to any public endpoint', async () => {
  expect(api.getPublicSurvey).toBeTypeOf('function')
  const requests = []
  api.surveyPublicClient.defaults.adapter = async config => {
    requests.push(config)
    return { data: { code: 0, data: {} }, status: 200, headers: {}, config }
  }
  localStorage.setItem('starhub-token', 'private')
  localStorage.setItem('starhub-tenant', '{"id":9}')
  await api.getPublicSurvey('a/b')
  await api.identifySurveyPhone('a/b', { phone: '13800000000', consent: true })
  await api.createSurveyPhoneChallenge('a/b', { phone: '13800000000', consent: true })
  await api.verifySurveyPhone('a/b', { challenge_id: 'c', code: '123456' })
  await api.submitSurvey('a/b', { version: 1, identity_token: 'i', submission_key: 'k', answers: {} })
  await api.getSurveyReceipt('a/b', { receipt_token: 'r' })
  expect(requests.map(r => r.url)).toEqual(['/public/surveys/a%2Fb', '/public/surveys/a%2Fb/identify',
    '/public/surveys/a%2Fb/phone-challenges', '/public/surveys/a%2Fb/verify-phone',
    '/public/surveys/a%2Fb/submissions', '/public/surveys/a%2Fb/submission-receipts'])
  requests.forEach(r => {
    expect(r.headers.Authorization).toBeUndefined()
    expect(r.headers['X-Tenant-Id']).toBeUndefined()
    expect(r.withCredentials).toBe(false)
  })
})
