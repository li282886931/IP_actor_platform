import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BrowserRouter } from 'react-router-dom'

import App from './App'
import { getAuthCaptcha, webLogin } from './api'
import { getCollaboration, collaborationMutation } from './collaborationApi'

vi.mock('./collaborationApi', () => ({ getCollaboration: vi.fn(), collaborationMutation: vi.fn() }))

vi.mock('./api', () => ({
  default: { get: vi.fn().mockResolvedValue({data:{data:{projects:[]}}}), post: vi.fn() },
  listAgentSources: vi.fn().mockResolvedValue({ data: { data: [] } }),
  getAdminWorkspace: vi.fn().mockResolvedValue({ data: { data: { summary: {}, sources: [], jobs: [] } } }),
  getBusinessWorkspace: vi.fn().mockResolvedValue({ data: { data: { projects: [] } } }),
  getBrandWorkspace: vi.fn().mockResolvedValue({ data: { data: { projects: [] } } }),
  getBrandAudience: vi.fn().mockResolvedValue({data:{data:{month:'2026-12',people:2,intents:3,cities:[{city:'杭州',people:2,intents:3}]}}}),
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
    ['Organizer', 'Organizer', '/operations/tasks', '执行待办'],
    ['Brand', 'Brand', '/partnership/evidence', '权益交付与验收'],
    ['Brand', 'Brand', '/partnership/opportunities', '受众与合作权益'],
    ['Brand', 'Brand', '/artist', '受众洞察'],
    ['Brand', 'Brand', '/partnership/audience', '受众洞察'],
    ['Government', 'Government', '/city/review', '报批与安全材料'],
    ['Audience', 'Audience', '/audience/reservations', '官方票夹与售后入口'],
    ['Audience', 'Audience', '/audience/demand', '地区呼声榜'],
  ])('routes %s to an independent business page', async (role, group, path, heading) => {
    localStorage.setItem('starhub-user', JSON.stringify({ id: 20, account: `${role}_account`, role, group_code: group }))
    window.history.replaceState({}, '', path)
    render(<BrowserRouter><App /></BrowserRouter>)
    expect(await screen.findByRole('heading', { name: heading, level: 2 })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '数据助手' })).toHaveLength(1)
  })
  it('opens the right-side assistant on a standard business page and lets the user choose an authorized project', async () => {
    const api = await import('./api')
    api.default.get.mockResolvedValueOnce({ data: { data: { projects: [{ id: 7, name: '可访问的演出项目' }] } } })
    localStorage.setItem('starhub-user', JSON.stringify({ id: 20, account: 'organizer', group_code: 'Organizer' }))
    window.history.replaceState({}, '', '/operations/tasks')
    render(<BrowserRouter><App /></BrowserRouter>)
    const trigger = screen.getByRole('button', { name: '数据助手' })
    expect(trigger).toHaveClass('pen-assistant-tab')
    expect(api.default.get).not.toHaveBeenCalled()
    await userEvent.click(trigger)
    const drawer = within(screen.getByRole('dialog', { name: '锐音场 · 数据助手' }))
    await userEvent.selectOptions(await drawer.findByLabelText('当前项目'), '7')
    expect(drawer.getByLabelText('问题')).toHaveAccessibleDescription('回车发送，Shift + 回车换行')
    await userEvent.click(drawer.getByRole('button', { name: '关闭' }))
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })
  it('shows the right-side assistant on administrator pages without granting business project access', async () => {
    render(<BrowserRouter><App /></BrowserRouter>)
    await screen.findByRole('heading', { name: '创建角色账号', level: 2 })
    const trigger = screen.getByRole('button', { name: '数据助手' })
    await userEvent.click(trigger)
    expect(within(screen.getByRole('dialog')).getByRole('region',{name:'通用问答'})).toBeInTheDocument()
  })
  it('does not duplicate the right-side assistant on Pen workspace routes', async () => {
    localStorage.setItem('starhub-user', JSON.stringify({ id: 20, account: 'organizer', group_code: 'Organizer' }))
    window.history.replaceState({}, '', '/operations/projects')
    render(<BrowserRouter><App /></BrowserRouter>)
    await screen.findByRole('heading', { name: '项目运营', level: 2 })
    expect(screen.getAllByRole('button', { name: '数据助手' })).toHaveLength(1)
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
  it('lets a root administrator grant a project from the sidebar and confirm its status', async () => {
    const data = {
      grant_duties: { Investor: ['collaborate','finance'] },
      projects: [{ id: 4, name: '成都演出' }],
      members: [
        { id: 9, name: '小程序用户', account: null, group_code: 'Investor' },
        { id: 3, name: '同名用户', account: 'user10', group_code: 'Investor' },
        { id: 2, name: '同名用户', account: 'user2', group_code: 'Investor' },
        { id: 8, name: '小程序用户', account: null, group_code: 'Investor' },
        { id: 7, name: '观众用户', account: 'audience', group_code: 'Audience' },
      ],
      grants: [],
    }
    getCollaboration.mockResolvedValueOnce({ data: { code: 0, data } })
      .mockResolvedValueOnce({ data: { code: 0, data: { ...data, grants: [{ id: 10, project_id: 4, user_id: 2, status: 'active', revision: 1, duties: ['collaborate', 'finance'] }] } } })
    collaborationMutation.mockResolvedValueOnce({ data: { code: 0 } })
    render(<BrowserRouter><App /></BrowserRouter>)
    const navigation = within(screen.getByRole('navigation', { name: '主导航' }))
    await userEvent.click(navigation.getByRole('link', { name: '项目授权' }))
    expect(window.location.pathname).toBe('/admin/project-grants')
    await userEvent.selectOptions(await screen.findByLabelText('管理项目'), '4')
    const accounts = screen.getByLabelText('授权账号')
    expect(Array.from(accounts.options, option => option.textContent)).toEqual([
      '请选择登录账号', 'user2', 'user10', '用户 #8（无登录账号）', '用户 #9（无登录账号）',
    ])
    await userEvent.selectOptions(accounts, '2')
    await userEvent.click(screen.getByRole('checkbox', { name: '财务与版本' }))
    await userEvent.click(screen.getByRole('button', { name: '保存项目授权' }))
    const table = within(await screen.findByRole('table', { name: '授权记录' }))
    const row = within(table.getByRole('row', { name: /成都演出.*user2/ }))
    expect(row.getByRole('cell', { name: '协作、财务' })).toBeInTheDocument()
    expect(row.getByRole('cell', { name: '有效' })).toBeInTheDocument()
    expect(collaborationMutation).toHaveBeenCalledWith('grants', { project_id: 4, user_id: 2, duties: ['collaborate', 'finance'] }, expect.any(String))
  })
  it.each([['AD01','/users','创建角色账号'],['AD03','/admin/project-grants','项目授权'],['AD02','/admin/data','数据接入'],['H02','/workbench/H02','数据接入']])('keeps root navigation and page content consistent for %s',async(code,path,label)=>{
    window.history.replaceState({},'', '/workbench/'+code)
    render(<BrowserRouter><App/></BrowserRouter>)
    await waitFor(()=>expect(window.location.pathname).toBe(path))
    const nav=within(screen.getByRole('navigation',{name:'账号与数据管理'}))
    expect(nav.getAllByRole('link')).toHaveLength(3)
    expect(nav.getByRole('link',{current:'location'})).toHaveTextContent(label)
    expect(within(screen.getByRole('navigation',{name:'主导航'})).getByRole('link',{current:'page'})).toHaveTextContent(label)
    expect(screen.queryByLabelText('当前项目')).toBeNull()
  })
  it.each([['Brand', '/projects/1'], ['Government', '/partnership/evidence'], ['Audience', '/city/review'], ['Investor', '/admin/project-grants']])('redirects %s from unauthorized deep links', async (role, path) => {
    localStorage.setItem('starhub-user', JSON.stringify({ id: 20, account: '用户', group_code: role }))
    window.history.replaceState({}, '', path)
    render(<BrowserRouter><App /></BrowserRouter>)
    await waitFor(() => expect(window.location.pathname).toBe('/'))
  })
  it.each([['Investor', '/investment/projects', '项目尽调与回报'], ['Artist', '/performer/profile', '艺人资料作品与粉丝活动']])('routes %s to its own pages', async (role, path, content) => {
    localStorage.setItem('starhub-user', JSON.stringify({ id: 20, account: '专属用户', role, group_code: role }))
    window.history.replaceState({}, '', path)
    render(<BrowserRouter><App /></BrowserRouter>)
    await waitFor(() => expect(screen.getByText(content)).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: '新建项目' })).not.toBeInTheDocument()
  })
  it('keeps the unbound artist profile and opportunities distinct when switching sidebar links', async () => {
    localStorage.setItem('starhub-user', JSON.stringify({ id: 20, account: '艺人用户', group_code: 'Artist' }))
    window.history.replaceState({}, '', '/performer/profile/')
    render(<BrowserRouter><App /></BrowserRouter>)
    const profile = await screen.findByRole('link', { name: '填写我的艺人资料' })
    expect(profile).toHaveAttribute('href', '/performer/profile?edit=1')
    expect(screen.getByText('作品与动态')).toBeInTheDocument()
    expect(screen.queryByText('本人演出邀请')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /1 艺人资料/ })).toHaveAttribute('aria-current', 'step')
    await userEvent.click(profile)
    const kind = await screen.findByRole('combobox', { name: '事项类型' })
    expect(kind).toHaveValue('profile_change')
    expect(screen.queryByRole('combobox', { name: '授权项目' })).not.toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('navigation', { name: '主导航' })).getByRole('link', { name: '演出机会' }))
    expect(await screen.findByText('本人演出邀请')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /3 演出邀约/ })).toHaveAttribute('aria-current', 'step')
    expect(screen.queryByText('作品与动态')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: '进入履约任务' }))
    expect(await screen.findByRole('heading', { name: '提交履约结果', level: 2 })).toBeInTheDocument()
  })
  it('takes an unbound artist from the homepage directly to the profile form without a project', async () => {
    localStorage.setItem('starhub-user', JSON.stringify({ id: 20, account: '艺人用户', group_code: 'Artist' }))
    getCollaboration.mockResolvedValue({data:{data:{projects:[],items:[],members:[{id:9,name:'资料管理员',group_code:'root'}],notifications:[],personal:[]}}})
    collaborationMutation.mockResolvedValue({data:{code:0}})
    render(<BrowserRouter><App /></BrowserRouter>)
    const prompt = within(await screen.findByRole('region', { name: '尚未关联艺人资料' }))
    await userEvent.click(prompt.getByRole('link', { name: '填写艺人资料' }))
    expect(await screen.findByRole('heading', { name: '填写艺人资料' })).toBeInTheDocument()
    expect(screen.queryByLabelText('授权项目')).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('事项标题'), '首次建档')
    await userEvent.selectOptions(screen.getByLabelText('处理人'), '9')
    await userEvent.type(screen.getByLabelText('艺人名称'), '独立艺人')
    await userEvent.click(screen.getByRole('button', { name: '保存草稿' }))
    expect(await screen.findByText('草稿已保存，请在事项列表确认并发送。')).toBeInTheDocument()
    expect(collaborationMutation).toHaveBeenCalledWith('items', {
      kind: 'profile_change', title: '首次建档', recipient_id: 9, payload: {name: '独立艺人'},
    }, expect.any(String))
  })
  it('does not show the profile setup prompt for a bound artist', async () => {
    const { default: api } = await import('./api')
    api.get.mockResolvedValueOnce({data:{data:{artist:{id:4,name:'已关联艺人'},projects:[]}}})
    localStorage.setItem('starhub-user', JSON.stringify({ id: 20, account: '艺人用户', group_code: 'Artist' }))
    render(<BrowserRouter><App /></BrowserRouter>)
    await waitFor(() => expect(screen.getByText('已关联艺人')).toBeInTheDocument())
    expect(screen.queryByRole('link', { name: '填写艺人资料' })).not.toBeInTheDocument()
  })
  it.each([
    ['/generate','/performer/community'],
    ['/preferences','/performer/opportunities'],
    ['/collaboration','/workbench/A07'],
    ['/collaboration?kind=profile_change','/performer/profile?edit=1'],
  ])('redirects the old artist URL %s to its Pen screen', async (from,to) => {
    localStorage.setItem('starhub-user', JSON.stringify({ id:20, account:'艺人用户', group_code:'Artist' }))
    window.history.replaceState({},'',from)
    render(<BrowserRouter><App/></BrowserRouter>)
    await waitFor(()=>expect(window.location.pathname+window.location.search).toBe(to))
  })
  it.each([['Investor', '/performer/profile', '评估事项'], ['Artist', '/investment/projects', '关联演出'], ['Artist', '/artist', '关联演出']])('redirects %s from another role route', async (role, path, content) => {
    localStorage.setItem('starhub-user', JSON.stringify({ id: 20, account: '专属用户', role, group_code: role }))
    window.history.replaceState({}, '', path)
    render(<BrowserRouter><App /></BrowserRouter>)
    expect(await screen.findByText(content)).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })
  beforeEach(() => {
    vi.clearAllMocks()
    getCollaboration.mockResolvedValue({data:{data:{projects:[],items:[],members:[],notifications:[],personal:[]}}})
    window.history.replaceState({}, '', '/')
    localStorage.setItem('starhub-login', 'true')
    localStorage.setItem('starhub-token', 'valid-session')
    localStorage.setItem('starhub-role', 'Organizer')
    localStorage.setItem('starhub-user', JSON.stringify({ account: 'root', role: 'Organizer', group_code: 'root', can_manage_users: true }))
  })

  afterEach(() => {
    cleanup()
    localStorage.clear()
  })

  it('keeps the login form and all role descriptions in the responsive login surface', async () => {
    localStorage.clear()
    window.history.replaceState({}, '', '/login')
    getAuthCaptcha.mockResolvedValueOnce({ data: { code: 0, data: {
      captcha_id: 'responsive-captcha', captcha_image: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    } } })
    const { container } = render(<BrowserRouter><App /></BrowserRouter>)
    expect(await screen.findByRole('img', { name: '登录验证码' })).toBeInTheDocument()
    const page = container.querySelector('.login-page')
    expect(page).toContainElement(screen.getByRole('heading', { name: '登录工作台' }))
    expect(page.querySelectorAll('.role-preview')).toHaveLength(7)
    expect(page).toContainElement(screen.getByPlaceholderText('输入邮箱或手机号'))
    expect(page).toContainElement(screen.getByPlaceholderText('输入登录密码'))
    expect(page).toContainElement(screen.getByPlaceholderText('输入图形验证码'))
    expect(page).toContainElement(screen.getByRole('button', { name: '登录', exact: true }))
    const footer = screen.getByRole('contentinfo')
    expect(footer).toHaveTextContent('北京汐音科技有限责任公司')
    expect(screen.getByRole('link', { name: '京ICP备2026080880号' })).toHaveAttribute('href', 'https://beian.miit.gov.cn/')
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

  it.each(['/admin/data', '/admin/project-grants', '/projects/1', '/operations/decision', '/collaboration'])('redirects an unauthenticated deep link %s to the login route', async path => {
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
    localStorage.setItem('starhub-user', JSON.stringify({ id: 11, account: '甲', role: 'Organizer' }))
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
      localStorage.setItem('starhub-user', JSON.stringify({ id: 12, account: '乙', role: 'Organizer' }))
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
    expect(sidebarNav.querySelectorAll('a')).toHaveLength(3)
    expect(sidebarNav.querySelector('a[href="/users"]')).toHaveTextContent('创建角色账号')
    expect(sidebarNav.querySelector('a[href="/admin/data"]')).toHaveTextContent('数据接入')

    const mobileTabbar = document.querySelector('.mobile-tabbar')
    expect(mobileTabbar.querySelectorAll('a')).toHaveLength(3)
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
    localStorage.setItem('starhub-user', JSON.stringify({ account: 'b_user', group_code: 'Organizer' }))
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
    await waitFor(() => expect(window.location.pathname).toBe('/workbench/B02'))
    expect(await screen.findByRole('dialog', { name: '新建演唱会项目' })).toBeInTheDocument()
  })

  it('uses root permissions instead of stale visitor role cache', async () => {
    localStorage.setItem('starhub-role', 'Audience')
    localStorage.setItem('starhub-user', JSON.stringify({ account: 'root', group_code: 'root' }))

    render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </BrowserRouter>,
    )

    expect(await within(screen.getByRole('navigation',{name:'主导航'})).findByRole('link', { name: '创建角色账号' })).toHaveAttribute('href', '/users')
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
    localStorage.setItem('starhub-role', 'Audience')
    localStorage.setItem('starhub-user', JSON.stringify({ account: 'c_user', role: 'Audience', group_code: 'Audience', phone: '13800000000' }))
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
          user: { account: 'b_user', name: '主办方用户', role: 'Organizer', group_code: 'Organizer', can_manage_users: false },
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
          user: { account: 'root', role: 'Organizer', group_code: 'root', can_manage_users: true },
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
