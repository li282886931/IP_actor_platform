export function loadErrorMessage(error, resource = '数据') {
  const status = error?.response?.status || error?.statusCode
  if (status === 401) return `登录已失效，请重新登录后查看${resource}。`
  if (status === 403) return `当前账号没有查看${resource}的权限，请联系管理员。`
  if (error?.code === 'INVALID_RESPONSE' || error?.code === 'BUSINESS_ERROR') return error.userMessage || `${resource}加载失败，请重试。`
  if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT' || error?.name === 'AbortError') return `${resource}加载超时，请重试。`
  return `${resource}加载失败，请重试。`
}
