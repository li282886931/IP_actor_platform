import API from './api'
import { getAuthHeaders } from './httpClient'

const headers = getAuthHeaders
export const getDecisionWorkspace = () => API.get('/decision/workspace', { headers: headers() })
export const getCalendarProjectData = (id, signal) => API.get(`/projects/${id}/data-context`, { headers: headers(), signal })
export const getProjectWeatherForecast = (id, signal) => API.get(`/projects/${id}/weather-forecast`, { headers: headers(), signal })
export const decisionMutation = (path, body, requestKey) => {
  const payload = { ...body, request_key: requestKey }
  const config = { headers: headers() }
  if (path.startsWith('actuals/')) return API.put(`/projects/${path.split('/')[1]}/actuals`, payload, config)
  if (path.startsWith('report/')) return API.post(`/projects/${path.split('/')[1]}/report`, payload, config)
  if (path.startsWith('calibrate/')) return API.post(`/reports/${path.split('/')[1]}/calibrate`, payload, config)
  if (path === 'cities') return API.post('/cities', payload, config)
  return API.post(`/decision/${path}`, payload, config)
}
export const replayDecisionReport = id => API.get(`/decision/reports/${id}/replay`, { headers: headers() })
export const calculateDecisionScenarios = (id, body) => API.post(`/decision/projects/${id}/scenarios`, body, { headers: headers() })
export const getProductSupplement = id => API.get(`/projects/${id}/supplement`, { headers: headers() })
export const supplementMutation = (id, action, body, requestKey) => API.post(`/projects/${id}/supplement/${action}`, { ...body, request_key: requestKey }, { headers: headers() })
