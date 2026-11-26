import axios from 'axios'

const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'
export const surveyManagerClient = axios.create({ baseURL })
export const surveyPublicClient = axios.create({ baseURL, withCredentials: false })
const headers = () => {
  let tenant
  try { tenant = JSON.parse(localStorage.getItem('starhub-tenant') || 'null') } catch { tenant = null }
  const token = localStorage.getItem('starhub-token')
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(tenant?.id ? { 'X-Tenant-Id': String(tenant.id) } : {}),
  }
}
const path = id => `/surveys/${encodeURIComponent(id)}`
const publicPath = token => `/public/surveys/${encodeURIComponent(token)}`
export const listSurveys = () => surveyManagerClient.get('/surveys', { headers: headers() })
export const createSurvey = config => surveyManagerClient.post('/surveys', config, { headers: headers() })
export const getSurvey = id => surveyManagerClient.get(path(id), { headers: headers() })
export const saveSurvey = (id, body) => surveyManagerClient.patch(path(id), body, { headers: headers() })
export const publishSurvey = (id, body) => surveyManagerClient.post(`${path(id)}/publish`, body, { headers: headers() })
export const changeSurveyState = (id, body) => surveyManagerClient.post(`${path(id)}/state`, body, { headers: headers() })
export const copySurvey = id => surveyManagerClient.post(`${path(id)}/copy`, {}, { headers: headers() })
export const listSurveySubmissions = (id, params = {}) => surveyManagerClient.get(`${path(id)}/submissions`, { params, headers: headers() })
export const getSurveyStats = (id, params = {}) => surveyManagerClient.get(`${path(id)}/stats`, { params, headers: headers() })
export const exportSurvey = (id, params) => surveyManagerClient.get(`${path(id)}/export`, { params, headers: headers(), responseType: 'blob' })
export const invalidateSurveySubmission = (id, submissionId, body) => surveyManagerClient.patch(`${path(id)}/submissions/${encodeURIComponent(submissionId)}`, body, { headers: headers() })
export const getPublicSurvey = token => surveyPublicClient.get(publicPath(token))
export const identifySurveyPhone = (token, body) => surveyPublicClient.post(`${publicPath(token)}/identify`, body)
export const createSurveyPhoneChallenge = (token, body) => surveyPublicClient.post(`${publicPath(token)}/phone-challenges`, body)
export const verifySurveyPhone = (token, body) => surveyPublicClient.post(`${publicPath(token)}/verify-phone`, body)
export const submitSurvey = (token, body) => surveyPublicClient.post(`${publicPath(token)}/submissions`, body, { timeout: 30000 })
export const getSurveyReceipt = (token, body) => surveyPublicClient.post(`${publicPath(token)}/submission-receipts`, body)
