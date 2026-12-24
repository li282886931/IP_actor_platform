import { upgradeStoredUser } from '../../ip_actor_uniapp_x/services/domain.js'

export const SESSION_EXPIRED_EVENT = 'starhub:session-expired'
export const SESSION_EXPIRED_MESSAGE = '登录已失效，请重新登录。'
export const LOGIN_PATH = '/login'

export function readStoredSession() {
  try {
    const token = localStorage.getItem('starhub-token')?.trim()
    const user = upgradeStoredUser(JSON.parse(localStorage.getItem('starhub-user') || 'null'))
    const tenant = JSON.parse(localStorage.getItem('starhub-tenant') || 'null')
    const authenticated = localStorage.getItem('starhub-login') === 'true' && Boolean(token && user && typeof user === 'object')
    return { authenticated, user: authenticated ? user : null, tenant: authenticated ? tenant : null }
  } catch {
    return { authenticated: false, user: null, tenant: null }
  }
}

export function expireSession(requestToken = localStorage.getItem('starhub-token'), requestTenantId) {
  // An old request must not clear an account that has logged in since it started.
  if ((localStorage.getItem('starhub-token')?.trim() || null) !== (requestToken?.trim() || null)) return false
  if (requestTenantId !== undefined) {
    let tenant
    try { tenant = JSON.parse(localStorage.getItem('starhub-tenant') || 'null') } catch { tenant = null }
    const currentId = Number(tenant?.id)
    const currentKey = Number.isSafeInteger(currentId) && currentId > 0 ? String(currentId) : ''
    if (currentKey !== String(requestTenantId || '')) return false
  }
  for (const key of ['starhub-token', 'starhub-user', 'starhub-tenant']) localStorage.removeItem(key)
  localStorage.setItem('starhub-login', 'false')
  window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT))
  return true
}
