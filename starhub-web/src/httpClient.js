import axios from 'axios'
import { expireSession } from './authSession'

export function resolveApiBase(env) {
  return env.VITE_API_BASE_URL || (env.PROD ? '/api' : 'http://127.0.0.1:8000')
}
export const API_BASE_URL = resolveApiBase(import.meta.env)
export const REQUEST_TIMEOUT = 30000
export const LONG_REQUEST_TIMEOUT = 300000
const anonymousPath = path => /^\/(?:api\/)?(auth|public)\//.test(String(path || '').replace(/^https?:\/\/[^/]+/, '').split('?')[0])
const longPath = path => /\/(agent\/chat|ai\/generate|feasibility-report|reference-decision-report|analysis-jobs|document-parse-jobs\/[^/]+\/run|external-data\/jobs\/[^/]+\/run|surveys\/[^/]+\/export)(\/|\?|$)/.test(path || '')

export function getAuthHeaders() {
  const token = localStorage.getItem('starhub-token')?.trim()
  let tenant
  try { tenant = JSON.parse(localStorage.getItem('starhub-tenant') || 'null') } catch { tenant = null }
  const tenantId = Number(tenant?.id)
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(Number.isSafeInteger(tenantId) && tenantId > 0 ? { 'X-Tenant-Id': String(tenantId) } : {}),
  }
}

export function apiErrorMessage(error, fallback = '请求失败，请重试。') {
  const status = error?.response?.status || error?.statusCode
  if (status === 401) return '登录已失效，请重新登录。'
  if (status === 403) return '当前账号没有执行此操作的权限，请联系管理员。'
  if (error?.code === 'INVALID_RESPONSE') return '返回数据不完整，请重试。'
  const detail = error?.response?.data?.detail || error?.response?.data?.message
  if (typeof detail === 'string' && /[\u4e00-\u9fff]/.test(detail)) return detail
  if (status === 409) return '数据状态已变化，请刷新后重试。'
  if (status === 422) return '提交信息不完整，请检查必填项。'
  if (status === 429) return '操作频繁，请稍后重试。'
  if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT' || error?.name === 'AbortError') return '请求超时，请重试。'
  if (typeof error?.message === 'string' && /[\u4e00-\u9fff]/.test(error.message)) return error.message
  return fallback
}

export function handleApiFailure(error, { token = null, tenantId, path = '', anonymous = false } = {}) {
  if (!anonymous && !anonymousPath(path) && error?.response?.status === 401) expireSession(token, tenantId)
  if (error?.name === 'AbortError') return Object.assign(new Error(apiErrorMessage(error)), { name: 'AbortError', cause: error, userMessage: apiErrorMessage(error) })
  error.userMessage = apiErrorMessage(error)
  error.message = error.userMessage
  return error
}

export function createApiClient({ anonymous = false } = {}) {
  const client = axios.create({ baseURL: API_BASE_URL, timeout: REQUEST_TIMEOUT, ...(anonymous ? { withCredentials: false } : {}) })
  client.interceptors.request.use(config => {
    // Resolve the current account at dispatch, including older wrappers that forgot headers.
    const publicRequest = anonymous || anonymousPath(config.url)
    const headers = publicRequest ? {} : getAuthHeaders()
    for (const name of ['Authorization', 'X-Tenant-Id']) {
      config.headers.delete(name)
      if (headers[name]) config.headers.set(name, headers[name])
    }
    config.sessionScope = { token: headers.Authorization?.slice(7) || null, tenantId: headers['X-Tenant-Id'] || null, path: config.url, anonymous: publicRequest }
    if (config.timeout === REQUEST_TIMEOUT && longPath(config.url)) config.timeout = LONG_REQUEST_TIMEOUT
    return config
  })
  client.interceptors.response.use(response => {
    const body = response.data
    if (body && typeof body === 'object' && !Array.isArray(body) && 'code' in body) {
      if (body.code !== 0 || !Object.prototype.hasOwnProperty.call(body, 'data')) {
        const error = Object.assign(new Error(), { code: body.code !== 0 ? 'BUSINESS_ERROR' : 'INVALID_RESPONSE', response, config: response.config })
        throw handleApiFailure(error, response.config?.sessionScope)
      }
    }
    // Preserve the envelope for existing callers, including blob exports and direct responses.
    return response
  }, error => Promise.reject(handleApiFailure(error, error.config?.sessionScope || {
    token: /^Bearer\s+(.+)$/i.exec(error.config?.headers?.Authorization || '')?.[1] || null,
    tenantId: error.config?.headers?.['X-Tenant-Id'], path: error.config?.url, anonymous,
  })))
  return client
}
