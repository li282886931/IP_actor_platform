import { createApiClient, getAuthHeaders, handleApiFailure, LONG_REQUEST_TIMEOUT } from './httpClient'

// macOS 上 localhost 会优先解析到 IPv6 ::1，而本地 uvicorn 默认只绑定 IPv4，
// 会导致验证码等接口随机连接失败；统一用 127.0.0.1，并允许部署时通过环境变量覆盖。
const API = createApiClient()

const stripThinkContent = (value = '') => value
  .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
  .replace(/^\s*<\/?think>\s*$/gim, '')
  .trim()

const parseSsePayload = (raw) => {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export const searchArtist = (q) => API.get(`/artists?q=${encodeURIComponent(q)}`)
const generationHeaders = getAuthHeaders

export const generateAI = (data) => API.post('/ai/generate', data, { headers: generationHeaders() })
export const downloadReportFile = (id) => API.get(`/reports/files/${id}`, { responseType: 'blob' })
export const listReportSuites = (id) => API.get(`/projects/${id}/report-suites`, { headers: getAuthHeaders() })
export const analyzeReportSuite = (id) => API.post(`/projects/${id}/report-suites/analyze`, { purpose: '项目综合分析与五份报告', use_ai: true }, { headers: getAuthHeaders(), timeout: LONG_REQUEST_TIMEOUT })
export const retryReportSuite = (id, suite) => API.post(`/projects/${id}/report-suites/${suite}/retry`, {}, { headers: getAuthHeaders(), timeout: LONG_REQUEST_TIMEOUT })
export const downloadReportSuite = (id, suite, file, preview = false) => API.get(`/projects/${id}/report-suites/${suite}/download`, { params: { ...(file ? { file } : {}), preview }, headers: getAuthHeaders(), responseType: 'blob', timeout: LONG_REQUEST_TIMEOUT })
export const generateAIImage = (data) => API.post('/ai/generate/image', data, { headers: generationHeaders(), timeout: 300000 })
export const getAIImage = (id) => API.get(`/ai/images/${id}`, { headers: generationHeaders() })
export const getInvestorWorkspace = () => API.get('/workspaces/investor', { headers: generationHeaders() })
export const getArtistWorkspace = () => API.get('/workspaces/artist', { headers: generationHeaders() })
export const getAdminWorkspace = () => API.get('/workspaces/admin', { headers: generationHeaders() })
export const getBusinessWorkspace = () => API.get('/workspaces/business', { headers: generationHeaders() })
export const getBrandWorkspace = () => API.get('/workspaces/brand', { headers: generationHeaders() })
export const getBrandAudience = month => API.get('/workspaces/brand/audience', { headers: generationHeaders(), params: {month: month || undefined} })
export const getGovernmentWorkspace = () => API.get('/workspaces/government', { headers: generationHeaders() })
export const getAudienceWorkspace = () => API.get('/workspaces/audience', { headers: generationHeaders() })
export const getAudienceDemand = (params) => API.get('/collaboration/audience-demand', { params, headers: generationHeaders() })
export const submitAudienceDemand = (data) => API.post('/collaboration/audience-demand', data, { headers: generationHeaders() })
export const generateAIStream = async (data, handlers = {}) => {
  const headers = generationHeaders()
  const scope = { token: headers.Authorization?.slice(7) || null, tenantId: headers['X-Tenant-Id'] || null, path: '/ai/generate/stream' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), LONG_REQUEST_TIMEOUT)
  try {
  const response = await fetch(`${API.defaults.baseURL}/ai/generate/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data),
    signal: controller.signal,
  })
  if (!response.ok) {
    let body
    try { body = await response.json() } catch { body = {} }
    throw handleApiFailure(Object.assign(new Error(), { response: { status: response.status, data: body } }), scope)
  }
  if (!response.body) throw new Error('STREAM_UNAVAILABLE')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let finalResult = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const events = buffer.split('\n\n')
    buffer = events.pop() || ''
    for (const eventText of events) {
      const dataLine = eventText.split('\n').find((line) => line.startsWith('data:'))
      if (!dataLine) continue
      const event = parseSsePayload(dataLine.replace(/^data:\s*/, ''))
      if (!event) continue
      if (event.event === 'error') throw new Error(event.message || '内容生成未完成')
      if (event.event === 'progress') handlers.onProgress?.(event.message || '')
      if (event.event === 'thought') handlers.onThought?.(stripThinkContent(event.content || ''))
      if (event.event === 'delta') handlers.onDelta?.(stripThinkContent(event.content || ''))
      if (event.event === 'final') {
        finalResult = stripThinkContent(event.result || '')
        handlers.onFinal?.(finalResult)
      }
    }
  }

  return finalResult
  } catch (error) {
    throw handleApiFailure(error, scope)
  } finally { clearTimeout(timer) }
}
export const listShows = (city) => API.get(`/shows?city=${encodeURIComponent(city || '')}`)
export const getShowRecommendations = (phone) => API.get(`/shows/recommendations?phone=${encodeURIComponent(phone || '')}`)
export const getShow = (id) => API.get(`/shows/${id}`)
export const mockOrder = (id, data) => API.post(`/shows/${id}/order`, data, { headers: generationHeaders() })
export const getDashboardAnalytics = () => API.get('/analytics/dashboard')
export const getTicketingSummary = () => API.get('/ticketing/summary')
export const getAuthCaptcha = () => API.get('/auth/captcha')
export const webLogin = (data) => API.post('/auth/web-login', data)
export const listUsers = (includeInactive = false) => API.get(includeInactive ? '/users?include_inactive=true' : '/users')
export const createUser = (data) => API.post('/users', data, { headers: generationHeaders() })
export const updateUser = (id, data) => API.patch(`/users/${id}`, data, { headers: generationHeaders() })
export const deleteUser = (id) => API.delete(`/users/${id}`)
export const listUserGroups = () => API.get('/user-groups')
export const listTenants = () => API.get('/tenants')
export const switchTenant = (tenantId) => API.post(`/tenants/switch?tenant_id=${encodeURIComponent(tenantId)}`)
export const listProjects = () => API.get('/projects')
export const createProject = (data) => API.post('/projects', data, { headers: generationHeaders() })
export const getProject = (id) => API.get(`/projects/${id}`)
export const listProjectVersions = (id) => API.get(`/projects/${id}/versions`)
export const createProjectVersion = (id, data) => API.post(`/projects/${id}/versions`, data, { headers: generationHeaders() })
export const calculateFinance = (data) => API.post('/finance/calculate', data, { headers: generationHeaders() })
export const calculateShow = (data) => API.post('/finance/show-calculation', data, { headers: generationHeaders() })
export const calculateBreakeven = (data) => API.post('/finance/breakeven', data)
export const createDecision = (data) => API.post('/decisions', data)
export const listTasks = (projectId) => API.get(`/tasks${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''}`)
export const createTask = (data) => API.post('/tasks', data)
export const submitTask = (id, data) => API.post(`/tasks/${id}/submit`, data)
export const listFacts = (projectId) => API.get(`/facts${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''}`)
export const createFact = (data) => API.post('/facts', data)
export const verifyFact = (id, data) => API.post(`/facts/${id}/verify`, data)
export const listAssumptions = (projectId) => API.get(`/assumptions${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''}`)
export const createAssumption = (data) => API.post('/assumptions', data)
export const listEvidences = (projectId, factId) => {
  const params = new URLSearchParams()
  if (projectId) params.set('project_id', projectId)
  if (factId) params.set('fact_id', factId)
  const query = params.toString()
  return API.get(`/evidences${query ? `?${query}` : ''}`)
}
export const createEvidence = (data) => API.post('/evidences/upload', data)
export const listGates = (projectId) => API.get(`/gates${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''}`)
export const createGate = (data) => API.post('/gates', data)
export const listRisks = (projectId) => API.get(`/risks${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''}`)
export const createRisk = (data) => API.post('/risks', data)
export const listExternalDataJobs = (projectId) => API.get(`/external-data/jobs${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''}`)
export const createExternalDataJob = (data) => API.post('/external-data/jobs', data)
export const runExternalDataJob = (id) => API.post(`/external-data/jobs/${id}/run`)
export const agentChat = (data) => API.post('/agent/chat', data, { headers: generationHeaders(), timeout: 450000 })
export const listAgentSources = (projectId) => API.get('/agent/sources', { params: { project_id: projectId }, headers: generationHeaders() })
export const listConnectorDefinitions = (params = {}) => API.get('/connector-definitions', { params, headers: generationHeaders() })
export const createCustomConnectorDefinition = (data) => API.post('/connector-definitions/custom', data, { headers: generationHeaders() })
export const registerDataSource = (data) => API.post('/data-sources/register', data, { headers: generationHeaders() })
export const updateDataSourceRegistration = (id, data) => API.patch(`/data-sources/${id}`, data, { headers: generationHeaders() })
export const testDataSourceRegistration = (id) => API.post(`/data-sources/${id}/test`, {}, { headers: generationHeaders() })
export const activateDataSourceRegistration = (id) => API.post(`/data-sources/${id}/activate`, {}, { headers: generationHeaders() })
export const disableDataSourceRegistration = (id) => API.post(`/data-sources/${id}/disable`, {}, { headers: generationHeaders() })
export const searchCases = (q) => API.get(`/cases/search?q=${encodeURIComponent(q || '')}`)
export const shareReport = (projectId, data) => API.post(`/reports/${projectId}/share`, data)
export const generateFeasibilityReport = (projectId, data) => API.post(`/projects/${projectId}/feasibility-report`, data)
export const generateReferenceDecisionReport = (projectId) => API.post(`/projects/${projectId}/reference-decision-report`)

export default API
