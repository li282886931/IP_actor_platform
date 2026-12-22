import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BrowserRouter } from 'react-router-dom'

import App from './App'
import { getAuthCaptcha, webLogin } from './api'

vi.mock('./api', () => ({
  listAgentSources: vi.fn().mockResolvedValue({ data: { data: [] } }),
  getAdminWorkspace: vi.fn().mockResolvedValue({ data: { data: { summary: {}, sources: [], jobs: [] } } }),
  getBusinessWorkspace: vi.fn().mockResolvedValue({ data: { data: { projects: [] } } }),
  getBrandWorkspace: vi.fn().mockResolvedValue({ data: { data: { projects: [] } } }),
  getGovernmentWorkspace: vi.fn().mockResolvedValue({ data: { data: { projects: [], venues: [] } } }),
  getAudienceWorkspace: vi.fn().mockResolvedValue({ data: { data: { shows: [], reservations: [] } } }),
  getAudienceDemand: vi.fn().mockResolvedValue({ data: { data: { artists: [], cities: [], ranking: [], total_intents: 0, total_artists: 0 } } }),
  submitAudienceDemand: vi.fn(),
  listConnectorDefinitions: vi.fn().mockResolvedValue({
    data: {
      code: 0,
      data: [{
        id: 1,
        key: 'amap',
        name: '高德场馆',
        source_kind: 'api',
        domain: 'venue',
        availability: 'available',
        auth_type: 'api_key',
        capabilities: ['read'],
        config_schema: { fields: [] },
        registration: null,
      }],
    },
  }),
  createCustomConnectorDefinition: vi.fn(),
  registerDataSource: vi.fn(),
  updateDataSourceRegistration: vi.fn(),
  testDataSourceRegistration: vi.fn(),
  activateDataSourceRegistration: vi.fn(),
  disableDataSourceRegistration: vi.fn(),
  getInvestorWorkspace: vi.fn().mockResolvedValue({ data: { data: { projects: [] } } }),
  getArtistWorkspace: vi.fn().mockResolvedValue({ data: { data: { artist: null, projects: [] } } }),
  agentChat: vi.fn(),
  createAssumption: vi.fn(),
  createEvidence: vi.fn(),
  createExternalDataJob: vi.fn(),
  createFact: vi.fn(),
  createGate: vi.fn(),
  createProject: vi.fn(),
  createRisk: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  getDashboardAnalytics: vi.fn().mockResolvedValue({
    data: {
      data: {
        summary: {
          active_projects: 0,
          pending_tasks: 0,
          reservations: 0,
          on_sale_shows: 0,
          neutral_profit_total: 0,
        },
      },
    },
  }),
  getProject: vi.fn(),
  getShowRecommendations: vi.fn().mockResolvedValue({ data: { data: [] } }),
  getTicketingSummary: vi.fn().mockResolvedValue({
    data: {
      data: {
        summary: {
          total_shows: 0,
          on_sale_shows: 0,
          reservation_count: 0,
        },
        shows: [],
        orders: [],
      },
    },
  }),
  listAssumptions: vi.fn().mockResolvedValue({ data: { data: [] } }),
  listEvidences: vi.fn().mockResolvedValue({ data: { data: [] } }),
  listExternalDataJobs: vi.fn().mockResolvedValue({ data: { data: [] } }),
  listFacts: vi.fn().mockResolvedValue({ data: { data: [] } }),
  listGates: vi.fn().mockResolvedValue({ data: { data: [] } }),
  listProjectVersions: vi.fn().mockResolvedValue({ data: { data: [] } }),
  listRisks: vi.fn().mockResolvedValue({ data: { data: [] } }),
  listUserGroups: vi.fn().mockResolvedValue({ data: { data: [] } }),
  listUsers: vi.fn().mockResolvedValue({ data: { data: [] } }),
  listProjects: vi.fn().mockResolvedValue({ data: { data: [] } }),
  listShows: vi.fn().mockResolvedValue({ data: { data: [] } }),
  listTasks: vi.fn().mockResolvedValue({ data: { data: [] } }),
  searchCases: vi.fn(),
  searchArtist: vi.fn().mockResolvedValue({ data: { data: [] } }),
  shareReport: vi.fn(),
  runExternalDataJob: vi.fn(),
  submitTask: vi.fn(),
  generateAI: vi.fn(),
  getAuthCaptcha: vi.fn().mockResolvedValue({
    data: {
      data: {
        captcha_id: 'captcha-1',
        captcha_image: 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22/%3E',
        expires_in_seconds: 300,
      },
    },
  }),
  getShow: vi.fn(),
  mockOrder: vi.fn(),
  updateUser: vi.fn(),
  verifyFact: vi.fn(),
  webLogin: vi.fn(),
}))

describe('App workbench shell', () => {
  it.each([
    ['B', 'B', '/operations/tasks', '执行待办'],
    ['Brand', 'Brand', '/partnership/evidence', '效果与证据'],
    ['G', 'G', '/city/review', '审批与安全'],
    ['C', 'C', '/audience/reservations', '我的预约'],
    ['C', 'C', '/audience/demand', '地区呼声榜'],
  ])('routes %s to an independent business page', async (role, group, path, heading) => {
    localStorage.setItem('starhub-user', JSON.stringify({ id: 20, account: `${role}_account`, role, group_code: group }))
    window.history.replaceState({}, '', path)
    render(<BrowserRouter><App /></BrowserRouter>)
    expect(await screen.findByRole('heading', { name: heading, level: 2 })).toBeInTheDocument()
  })
  it.each(['/', '/collaboration', '/preferences', '/artist', '/generate', '/show/1', '/projects/1', '/operations/projects'])('redirects root from %s to account creation without business requests', async path => {
    window.history.replaceState({}, '', path)
    render(<BrowserRouter><App /></BrowserRouter>)
    expect(await screen.findByRole('heading', { name: '创建角色账号', level: 2 })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/users')
    expect(screen.queryByRole('button', { name: '新建项目' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '修改' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '删除' })).not.toBeInTheDocument()
    const api = await import('./api')
    expect(api.getAdminWorkspace).not.toHaveBeenCalled()
    expect(api.getProject).not.toHaveBeenCalled()
    expect(api.getShow).not.toHaveBeenCalled()
  })
  it.each([['Brand', '/projects/1'], ['G', '/partnership/evidence'], ['C', '/city/review']])('redirects %s from unauthorized deep links', async (role, path) => {
    localStorage.setItem('starhub-user', JSON.stringify({ id: 20, account: '用户', group_code: role }))
    window.history.replaceState({}, '', path)
    render(<BrowserRouter><App /></BrowserRouter>)
    await waitFor(() => expect(window.location.pathname).toBe('/'))
  })
  it.each([['Investor', '/investment/projects', '项目清单'], ['Artist', '/performer/profile', '尚未关联艺人资料']])('routes %s to its own pages', async (role, path, content) => {
    localStorage.setItem('starhub-user', JSON.stringify({ id: 20, account: '专属用户', role, group_code: role }))
    window.history.replaceState({}, '', path)
    render(<BrowserRouter><App /></BrowserRouter>)
    expect(await screen.findByText(content)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '新建项目' })).not.toBeInTheDocument()
  })
  it.each([['Investor', '/performer/profile', '投资评估概览'], ['Artist', '/investment/projects', '我的演出工作台'], ['Artist', '/artist', '我的演出工作台']])('redirects %s from another role route', async (role, path, content) => {
    localStorage.setItem('starhub-user', JSON.stringify({ id: 20, account: '专属用户', role, group_code: role }))
    window.history.replaceState({}, '', path)
    render(<BrowserRouter><App /></BrowserRouter>)
    expect(await screen.findByText(content)).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })
  beforeEach(() => {
    vi.clearAllMocks()
    window.history.replaceState({}, '', '/')
    localStorage.setItem('starhub-login', 'true')
    localStorage.setItem('starhub-token', 'valid-session')
    localStorage.setItem('starhub-role', 'B')
    localStorage.setItem('starhub-user', JSON.stringify({ account: 'root', role: 'B', group_code: 'root', can_manage_users: true }))
  })

  afterEach(() => {
    cleanup()
    localStorage.clear()
  })

  it('rejects the legacy logged-in flag when no session token exists', async () => {
    localStorage.removeItem('starhub-token')
    window.history.replaceState({}, '', '/admin/data')
    render(<BrowserRouter><App /></BrowserRouter>)
    expect(await screen.findByRole('heading', {name:'登录工作台'})).toBeInTheDocument()
    expect(screen.getByText('登录已失效，请重新登录。')).toBeInTheDocument()
    expect(localStorage.getItem('starhub-login')).toBe('false')
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    const api = await import('./api')
    expect(api.listConnectorDefinitions).not.toHaveBeenCalled()
  })

  it('returns to login in the same tab when an authenticated request expires', async () => {
    window.history.replaceState({}, '', '/admin/data')
    render(<BrowserRouter><App /></BrowserRouter>)
    await screen.findByRole('heading', {name:'数据连接器'})
    const {expireSession}=await import('./authSession')
    act(()=>expireSession('valid-session'))
    expect(await screen.findByRole('heading', {name:'登录工作台'})).toBeInTheDocument()
    expect(screen.getByText('登录已失效，请重新登录。')).toBeInTheDocument()
    expect(localStorage.getItem('starhub-user')).toBeNull()
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(screen.queryByRole('navigation', { name: '主导航' })).not.toBeInTheDocument()
  })

  it.each(['/admin/data', '/projects/1', '/operations/decision', '/collaboration'])('redirects an unauthenticated deep link %s to the login route', async path => {
    localStorage.clear()
    window.history.replaceState({}, '', path)
    render(<BrowserRouter><App /></BrowserRouter>)
    expect(await screen.findByRole('heading', { name: '登录工作台' })).toBeInTheDocument()
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(screen.queryByRole('navigation', { name: '主导航' })).not.toBeInTheDocument()
  })

  it('redirects a real client 401 to login and removes the failed workspace', async () => {
    const { createApiClient } = await import('./httpClient')
    const client = createApiClient()
    client.defaults.adapter = config => Promise.reject({ config, response: { status: 401, data: { detail: 'Invalid session' } } })
    const api = await import('./api')
    api.listConnectorDefinitions.mockImplementationOnce(() => client.get('/connector-definitions'))
    window.history.replaceState({}, '', '/admin/data')
    render(<BrowserRouter><App /></BrowserRouter>)
    expect(await screen.findByRole('heading', { name: '登录工作台' })).toBeInTheDocument()
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(screen.getByText('登录已失效，请重新登录。')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '数据连接器' })).not.toBeInTheDocument()
    expect(localStorage.getItem('starhub-token')).toBeNull()
  })

  it('redirects to login when another tab removes the session', async () => {
    window.history.replaceState({}, '', '/admin/data')
    render(<BrowserRouter><App /></BrowserRouter>)
    await screen.findByRole('heading', { name: '数据连接器' })
    act(() => {
      localStorage.removeItem('starhub-token')
      window.dispatchEvent(new StorageEvent('storage', { key: 'starhub-token' }))
    })
    expect(await screen.findByRole('heading', { name: '登录工作台' })).toBeInTheDocument()
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
  })

  it('keeps a current session on a permission denial', async () => {
    const { createApiClient } = await import('./httpClient')
    const client = createApiClient()
    client.defaults.adapter = config => Promise.reject({ config, response: { status: 403, data: { detail: 'Permission denied' } } })
    const api = await import('./api')
    api.listConnectorDefinitions.mockImplementationOnce(() => client.get('/connector-definitions'))
    window.history.replaceState({}, '', '/admin/data')
    render(<BrowserRouter><App /></BrowserRouter>)
    expect(await screen.findByText('缺少数据接入管理权限，请联系管理员。')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/admin/data')
    expect(localStorage.getItem('starhub-token')).toBe('valid-session')
  })

  it('switches generation state when another tab changes the logged in account', async () => {
    window.history.replaceState({}, '', '/generate')
    localStorage.setItem('starhub-user', JSON.stringify({ id: 11, account: '甲', role: 'B' }))
    localStorage.setItem('starhub-tenant', JSON.stringify({ id: 1 }))
    localStorage.setItem('starhub-ai-generation-state:1:11', JSON.stringify({
      status: 'success', result: '甲的文案', form: { artist: '甲的艺人' },
    }))
    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )
    expect(screen.getByText('甲的文案')).toBeInTheDocument()
    act(() => {
      localStorage.setItem('starhub-user', JSON.stringify({ id: 12, account: '乙', role: 'B' }))
      window.dispatchEvent(new StorageEvent('storage', { key: 'starhub-user' }))
    })
    expect(screen.queryByText('甲的文案')).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText('输入艺人名称')).toHaveValue('')
    await userEvent.click(screen.getByRole('button', { name: '退出' }))
    expect(screen.queryByText('甲的文案')).not.toBeInTheDocument()
  })

  it('renders a desktop workbench without the old preview column', async () => {
    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    expect(screen.getByRole('navigation', { name: '主导航' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '创建角色账号', level: 2 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '退出' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '切换账号' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Demo|MVP/i)).not.toBeInTheDocument()
    expect(document.querySelector('.showcase')).not.toBeInTheDocument()
    expect(document.querySelector('.phone-frame')).not.toBeInTheDocument()
  })

  it('uses the same brand asset in the sidebar and browser tab', () => {
    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    const favicon = document.head.querySelector('link[rel="icon"]')
    expect(favicon).toBeInTheDocument()
    expect(favicon?.getAttribute('href')).toBe('/favicon.svg')
    expect(document.querySelector('.sidebar-brand img')).toHaveAttribute('src', '/favicon.svg')
  })

  it('keeps sidebar workspace entries clickable after login', async () => {
    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    const sidebarNav = document.querySelector('.sidebar-nav')
    expect(sidebarNav.querySelectorAll('a')).toHaveLength(2)
    expect(sidebarNav.querySelector('a[href="/users"]')).toHaveTextContent('创建角色账号')
    expect(sidebarNav.querySelector('a[href="/admin/data"]')).toHaveTextContent('数据接入')

    const mobileTabbar = document.querySelector('.mobile-tabbar')
    expect(mobileTabbar.querySelectorAll('a')).toHaveLength(2)
    expect(mobileTabbar.querySelector('a[href="/users"]')).toHaveTextContent('创建账号')
    expect(mobileTabbar.querySelector('a[href="/admin/data"]')).toHaveTextContent('数据接入')
  })

  it('renders the connector registry independently at /admin/data', async () => {
    window.history.replaceState({}, '', '/admin/data')
    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    expect(await screen.findByRole('heading', { name: '数据连接器', level: 2 })).toBeInTheDocument()
    expect(screen.getByText('高德场馆')).toBeInTheDocument()
    expect(screen.queryByText('数据接入与质量')).not.toBeInTheDocument()
    const api = await import('./api')
    expect(api.getAdminWorkspace).not.toHaveBeenCalled()
  })

  it('opens project creation from the host shell and shows the current avatar', async () => {
    localStorage.setItem('starhub-user', JSON.stringify({ account: 'b_user', group_code: 'B' }))
    const user = userEvent.setup()
    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    expect(screen.queryByLabelText('通知（暂无未读）')).not.toBeInTheDocument()
    const createButton = screen.getByRole('button', { name: /新建项目/ })
    expect(createButton).toBeInTheDocument()
    expect(document.querySelector('.user-avatar')).toHaveTextContent('B')

    await user.click(createButton)
    await waitFor(() => expect(screen.getByLabelText('项目名称')).toHaveFocus(), { timeout: 5000 })
    expect(window.location.pathname).toBe('/operations/projects')
    await user.click(screen.getByRole('button', {name: '取消'}))
    await user.click(createButton)
    expect(screen.getByLabelText('项目名称')).toHaveFocus()
  })

  it('uses root permissions instead of stale visitor role cache', async () => {
    localStorage.setItem('starhub-role', 'C')
    localStorage.setItem('starhub-user', JSON.stringify({ account: 'root', group_code: 'root' }))

    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    expect(await screen.findByRole('link', { name: /创建角色账号/ })).toHaveAttribute('href', '/users')
    expect(screen.queryByRole('link', { name: /工作台/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /演出发现/ })).not.toBeInTheDocument()
  })

  it('does not show manual role selectors after login', async () => {
    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    expect(screen.queryByLabelText('当前角色')).not.toBeInTheDocument()
  })

  it('keeps audience users away from the AI generation workspace', async () => {
    localStorage.setItem('starhub-role', 'C')
    localStorage.setItem('starhub-user', JSON.stringify({ account: 'c_user', role: 'C', group_code: 'C', phone: '13800000000' }))
    window.history.pushState({}, '', '/generate')

    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    expect(screen.getByRole('link', { name: /演出发现/ })).toHaveAttribute('href', '/audience/discover')
    expect(screen.queryByRole('link', { name: /AI 推荐|AI 宣发/ })).not.toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '我的现场', level: 2 })).toBeInTheDocument()
    expect(screen.queryByText('AI 宣发内容生成')).not.toBeInTheDocument()
  })

  it('returns to the main workbench when logging in with a non-root account after leaving user management', async () => {
    window.history.pushState({}, '', '/users')
    webLogin.mockResolvedValue({
      data: {
        data: {
          token: 'dev-token-2-1',
          user: { account: 'b_user', name: '主办方用户', role: 'B', group_code: 'B', can_manage_users: false },
          current_tenant: { id: 1, name: '锐音场默认空间' },
        },
      },
    })
    const user = userEvent.setup()

    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    expect(await screen.findByText('选择业务角色并创建对应账号，登录后由该账号进入专属页面。')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '退出' }))
    expect(screen.getByRole('heading', { name: '登录工作台' })).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText('输入邮箱或手机号'), 'b_user')
    await user.type(screen.getByPlaceholderText('输入登录密码'), '123456')
    await user.type(screen.getByPlaceholderText('输入图形验证码'), 'AB12')
    await user.click(screen.getByRole('button', { name: /登录/ }))

    expect(await screen.findByRole('heading', { name: '主办方经营工作台', level: 2 })).toBeInTheDocument()
    expect(screen.queryByText('无权访问用户管理')).not.toBeInTheDocument()
  })

  it('clears readable cookies when logging out', async () => {
    document.cookie = 'session_token=abc123; path=/'
    document.cookie = 'tenant_id=1; path=/'
    const user = userEvent.setup()

    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    await user.click(screen.getByRole('button', { name: '退出' }))

    expect(document.cookie).not.toContain('session_token=')
    expect(document.cookie).not.toContain('tenant_id=')
  })

  it('authenticates through the shared backend before entering the workbench', async () => {
    localStorage.clear()
    webLogin.mockResolvedValue({
      data: {
        data: {
          token: 'dev-token-1-1',
          user: { account: 'root', role: 'B', group_code: 'root', can_manage_users: true },
          current_tenant: { id: 1, name: '锐音场默认空间' },
        },
      },
    })
    const user = userEvent.setup()

    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    expect(await screen.findByRole('img', { name: '登录验证码' })).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('输入邮箱或手机号'), 'operator@ruiyinchang.com')
    await user.type(screen.getByPlaceholderText('输入登录密码'), '123456')
    await user.type(screen.getByPlaceholderText('输入图形验证码'), 'AB12')
    await user.click(screen.getByRole('button', { name: /登录/ }))

    expect(webLogin).toHaveBeenCalledWith({
      account: 'operator@ruiyinchang.com',
      password: '123456',
      captcha_id: 'captcha-1',
      captcha_code: 'AB12',
    })
    expect(await screen.findByRole('navigation', { name: '主导航' })).toBeInTheDocument()
    expect(localStorage.getItem('starhub-token')).toBe('dev-token-1-1')
    await waitFor(() => expect(window.location.pathname).toBe('/users'))
  })

  it('loads and refreshes backend captcha on the login screen', async () => {
    localStorage.clear()
    const user = userEvent.setup()

    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    expect(await screen.findByRole('img', { name: '登录验证码' })).toBeInTheDocument()
    expect(getAuthCaptcha).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: '换一张验证码' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '点击刷新验证码' }))

    expect(getAuthCaptcha).toHaveBeenCalledTimes(2)
  })

  it('shows a retry button and recovers when the captcha request fails', async () => {
    localStorage.clear()
    getAuthCaptcha.mockRejectedValueOnce(new Error('network down'))
    const user = userEvent.setup()

    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    const retryButton = await screen.findByRole('button', { name: '点击重试' })
    expect(retryButton).toBeInTheDocument()
    expect(screen.getByText('验证码加载失败，请点击右侧区域重试。')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: '登录验证码' })).not.toBeInTheDocument()
    expect(getAuthCaptcha).toHaveBeenCalledTimes(1)

    await user.click(retryButton)

    expect(await screen.findByRole('img', { name: '登录验证码' })).toBeInTheDocument()
    expect(getAuthCaptcha).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: '点击重试' })).not.toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText('验证码加载失败，请点击右侧区域重试。')).not.toBeInTheDocument()
    })
  })

  it('refreshes the captcha after logging out to the login screen', async () => {
    const user = userEvent.setup()

    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    expect(screen.getByRole('button', { name: '退出' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '退出' }))

    expect(await screen.findByRole('img', { name: '登录验证码' })).toBeInTheDocument()
    await waitFor(() => {
      expect(getAuthCaptcha).toHaveBeenCalledTimes(1)
    })
  })

  it('shows the backend captcha error when login verification fails', async () => {
    localStorage.clear()
    webLogin.mockRejectedValue({
      response: {
        data: {
          detail: 'Invalid captcha',
        },
      },
    })
    const user = userEvent.setup()

    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    expect(await screen.findByRole('img', { name: '登录验证码' })).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('输入邮箱或手机号'), 'root')
    await user.type(screen.getByPlaceholderText('输入登录密码'), '123456')
    await user.type(screen.getByPlaceholderText('输入图形验证码'), 'AB12')
    await user.click(screen.getByRole('button', { name: /登录/ }))

    expect(await screen.findByText('验证码错误，请重新输入。')).toBeInTheDocument()
  })

  it('does not expose role selection on the login screen', () => {
    localStorage.clear()

    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    expect(screen.queryByText('登录角色')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /品牌方/ })).not.toBeInTheDocument()
  })
})
