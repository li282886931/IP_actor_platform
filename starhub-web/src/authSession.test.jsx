import { afterEach, expect, it, vi } from 'vitest'
import { expireSession, readStoredSession, SESSION_EXPIRED_EVENT } from './authSession'

afterEach(()=>{localStorage.clear();vi.restoreAllMocks()})
it('requires a token as well as the old login flag and account cache',()=>{
  localStorage.setItem('starhub-login','true');localStorage.setItem('starhub-user',JSON.stringify({id:1,group_code:'root'}))
  expect(readStoredSession()).toEqual({authenticated:false,user:null,tenant:null})
  localStorage.setItem('starhub-token','signed-session')
  expect(readStoredSession().authenticated).toBe(true)
  localStorage.setItem('starhub-user','broken')
  expect(readStoredSession().authenticated).toBe(false)
})
it('clears expired credentials and notifies the current tab',()=>{
  localStorage.setItem('starhub-login','true');localStorage.setItem('starhub-token','expired');localStorage.setItem('starhub-user','{}');localStorage.setItem('starhub-tenant','{}')
  const listener=vi.fn();window.addEventListener(SESSION_EXPIRED_EVENT,listener)
  expect(expireSession('expired')).toBe(true)
  expect(readStoredSession().authenticated).toBe(false)
  expect(localStorage.getItem('starhub-token')).toBeNull()
  expect(localStorage.getItem('starhub-user')).toBeNull()
  expect(localStorage.getItem('starhub-tenant')).toBeNull()
  expect(listener).toHaveBeenCalledTimes(1)
  window.removeEventListener(SESSION_EXPIRED_EVENT,listener)
})
it('does not let a late 401 from an old account erase a newly logged in session',()=>{
  localStorage.setItem('starhub-token','new-session');localStorage.setItem('starhub-user','{}');localStorage.setItem('starhub-login','true')
  expect(expireSession('old-session')).toBe(false)
  expect(localStorage.getItem('starhub-token')).toBe('new-session')
  expect(readStoredSession().authenticated).toBe(true)
})
it('does not clear a new customer space when an old request rejects the same token',()=>{
  localStorage.setItem('starhub-token','same-token');localStorage.setItem('starhub-tenant','{"id":9}');localStorage.setItem('starhub-user','{}');localStorage.setItem('starhub-login','true')
  expect(expireSession('same-token','7')).toBe(false)
  expect(localStorage.getItem('starhub-token')).toBe('same-token')
  expect(expireSession('same-token','9')).toBe(true)
})
it('compares the same normalized token and tenant that are transmitted on a request',()=>{
  localStorage.setItem('starhub-token',' expired ');localStorage.setItem('starhub-tenant','{"id":"07"}');localStorage.setItem('starhub-login','true')
  expect(expireSession('expired','7')).toBe(true)
  expect(localStorage.getItem('starhub-token')).toBeNull()
})
