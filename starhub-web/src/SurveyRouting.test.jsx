import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'
import { getAuthCaptcha } from './api'
import { canAccessRoute, navigationByRole } from './roleConfig'

vi.mock('./pages/PublicSurvey', () => ({ default: () => <h1>公开填写问卷</h1> }))
vi.mock('./pages/SurveyManagement', async () => {
  const { useParams } = await import('react-router-dom')
  return { default: () => <><h2>调查问卷管理</h2><p>问卷编号：{useParams().id || '列表'}</p></> }
})
vi.mock('./pages/BusinessWorkspace', () => ({ default: () => <h2>经营工作台</h2> }))
vi.mock('./api', async importOriginal => ({
  ...await importOriginal(),
  getAuthCaptcha: vi.fn().mockResolvedValue({ data: { data: {} } }),
}))

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.clearAllMocks()
  window.history.replaceState({}, '', '/')
})

it.each([false, true])('opens a public survey outside login guard, logged in: %s', async loggedIn => {
  localStorage.setItem('starhub-login', String(loggedIn))
  window.history.replaceState({}, '', '/q/public-token')
  render(<BrowserRouter><App /></BrowserRouter>)
  expect(await screen.findByRole('heading', { name: '公开填写问卷' })).toBeInTheDocument()
  expect(screen.queryByText('登录工作台')).not.toBeInTheDocument()
  expect(getAuthCaptcha).not.toHaveBeenCalled()
})

it.each(['/operations/surveys', '/operations/surveys/17'])('routes B survey management at %s', async path => {
  localStorage.setItem('starhub-login', 'true')
  localStorage.setItem('starhub-token', 'survey-session')
  localStorage.setItem('starhub-user', JSON.stringify({ id: 2, group_code: 'Organizer', name: '主办方' }))
  window.history.replaceState({}, '', path)
  render(<BrowserRouter><App /></BrowserRouter>)
  expect(await screen.findByRole('heading', { name: '调查问卷管理' })).toBeInTheDocument()
  expect(screen.getByText(`问卷编号：${path.endsWith('/17') ? '17' : '列表'}`)).toBeInTheDocument()
  await waitFor(() => expect(window.location.pathname).toBe(path))
})

it('limits survey navigation and detail access to B', () => {
  expect(navigationByRole.Organizer.some(i => i.to === '/operations/surveys')).toBe(true)
  expect(canAccessRoute('Organizer', '/operations/surveys/17')).toBe(true)
  for (const role of ['Admin', 'Audience', 'Artist', 'Brand', 'Government', 'Investor']) {
    expect(canAccessRoute(role, '/operations/surveys')).toBe(false)
    expect(canAccessRoute(role, '/operations/surveys/17')).toBe(false)
  }
})
