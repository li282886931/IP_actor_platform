import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import DecisionPlatform from './DecisionPlatform'
import { getDecisionWorkspace, decisionMutation, getCalendarProjectData, getProjectWeatherForecast } from '../decisionApi'

vi.mock('../decisionApi', () => ({ getDecisionWorkspace: vi.fn(), getCalendarProjectData: vi.fn(), getProjectWeatherForecast: vi.fn(), decisionMutation: vi.fn(), calculateDecisionScenarios: vi.fn(), getProductSupplement: vi.fn().mockResolvedValue({ data: { data: { configs: [], assessments: [], catalog: {} } } }), supplementMutation: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers() })
const config = { thresholds: { comprehensive_breakeven: .5, stop_loss: .3, public_sale: .85, artist_fee: .6, presale: .5, large_spend: null, application_days: 60, permit_days: 14 }, dimensions: [], conditions: [] }
const data = (extra = {}) => ({ projects: [], records: [], stream: [], calendar: [], shows: [], cities: [], default_config: config, rules: [], ...extra })
const renderPage = (role = 'Organizer', mode = 'decision') => render(<MemoryRouter><DecisionPlatform role={role} mode={mode} /></MemoryRouter>)
it('explains a decision workspace permission failure',async()=>{
  getDecisionWorkspace.mockRejectedValueOnce({response:{status:403}})
  renderPage()
  expect(await screen.findByText('当前账号没有查看决策工作台的权限，请联系管理员。')).toBeInTheDocument()
})

it('shows configuration gaps without invented scores and renders report redlines', async () => {
  getDecisionWorkspace.mockResolvedValue({ data: { data: data({ projects: [{ id: 3, name: '真实项目', stage: 'initiation', reports: [
    { id: 4, rule_version_id: 2, verification_status: 'pending', result: { status: 'vetoed', finance: { pure_breakeven: .7, comprehensive_breakeven: .6 }, score: { value: null, status: 'pending_configuration' }, vetoes: ['V2'], warnings: [], plan_triggers: [], configuration_gaps: ['dimensions', 'conditions'], missing_fields: [] } },
  ], evidences: [], actuals: null }] }) } })
  renderPage()
  expect(await screen.findByText('真实项目')).toBeInTheDocument()
  expect(screen.getByText('综合保本超过红线')).toBeInTheDocument()
  expect(screen.getByText('评分卡待配置')).toBeInTheDocument()
  expect(screen.getByText('60.00%')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '推进下一阶段' })).toBeDisabled()
})

it('lets the user browse any decision stage without advancing the actual project stage',async()=>{
  getDecisionWorkspace.mockResolvedValue({data:{data:data({projects:[{id:3,name:'测试项目',stage:'initiation'}]})}})
  renderPage()
  const navigation=within(await screen.findByRole('navigation',{name:'查看项目阶段'}))
  expect(navigation.getByRole('button',{name:'立项'})).toHaveAttribute('aria-current','step')
  await userEvent.click(navigation.getByRole('button',{name:'票务'}))
  expect(navigation.getByRole('button',{name:'票务'})).toHaveAttribute('aria-current','step')
  expect(navigation.getByRole('button',{name:'立项'})).not.toHaveAttribute('aria-current')
  expect(screen.getByText('查看阶段：票务 · 项目实际阶段：立项')).toBeInTheDocument()
  expect(decisionMutation).not.toHaveBeenCalled()
})

it('saves real brand valuation parameters and requires an authorized project', async () => {
  getDecisionWorkspace.mockResolvedValue({ data: { data: data({ projects: [{ id: 3, name: '合作项目', reports: [], evidences: [] }] }) } })
  decisionMutation.mockResolvedValue({ data: { data: {} } })
  renderPage('Brand', 'valuation')
  await screen.findByRole('heading', { name: '品牌权益与效果' })
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('记录名称'), '品牌合作')
  await user.type(screen.getByLabelText('赞助投入（元）'), '50000')
  await user.click(screen.getByRole('button', { name: '保存测算记录' }))
  expect(decisionMutation).toHaveBeenCalledWith('records', expect.objectContaining({
    kind: 'sponsorship', project_id: 3, payload: expect.objectContaining({ investment: 50000 }),
  }), expect.any(String))
})

it('explains why actual sales ROI is withheld without blocking saving the brand record', async () => {
  getDecisionWorkspace.mockResolvedValue({ data: { data: data({ projects: [{ id: 3, name: '合作项目' }],
    records: [{ id: 9, kind: 'sponsorship', project_id: 3, title: '待核验销售记录', status: 'pending',
      payload: { actual_sales_profit: 0 }, result: { roi: .5, sales_roi: null } }] }) } })
  renderPage('Brand', 'valuation')
  expect(await screen.findByText(/实际销售 ROI 待补齐/)).toBeInTheDocument()
  expect(screen.getByText('50.00%')).toBeInTheDocument()
  await userEvent.selectOptions(screen.getByLabelText('补充明细（选填）'), '销售与归因')
  expect(screen.getByText(/关联本项目证明材料并完成核验后计算/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '保存测算记录' })).toBeEnabled()
})

it('omits the empty project picker and project-dependent form for brand valuation', async () => {
  getDecisionWorkspace.mockResolvedValueOnce({data:{data:data()}})
  render(<MemoryRouter initialEntries={['/partnership/valuation?project=999']}><DecisionPlatform role="Brand" mode="valuation" recordKind="sponsorship" /></MemoryRouter>)
  expect(await screen.findByRole('heading',{name:'已保存记录'})).toBeInTheDocument()
  expect(screen.getByText('暂无记录')).toBeInTheDocument()
  expect(screen.queryByLabelText('当前授权项目')).not.toBeInTheDocument()
  expect(screen.queryByText(/暂无已授权项目|请先选择已授权项目/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'保存测算记录'})).not.toBeInTheDocument()
})

it('saves a brand sponsorship with just a title and no invented amounts',async()=>{
  getDecisionWorkspace.mockResolvedValue({data:{data:data({projects:[{id:3,name:'合作项目'}]})}})
  decisionMutation.mockResolvedValue({data:{data:{}}})
  render(<MemoryRouter><DecisionPlatform role="Brand" mode="valuation" recordKind="sponsorship"/></MemoryRouter>)
  const title=await screen.findByLabelText('记录名称')
  expect(title.closest('form').querySelectorAll('input,textarea')).toHaveLength(2)
  await userEvent.type(title,'合作意向')
  await userEvent.click(screen.getByRole('button',{name:'保存测算记录'}))
  expect(decisionMutation).toHaveBeenCalledWith('records',expect.objectContaining({title:'合作意向',project_id:3,payload:{}}),expect.any(String))
})
it('retains optional values including zero when switching sections and submitting',async()=>{
  getDecisionWorkspace.mockResolvedValue({data:{data:data({projects:[{id:3,name:'合作项目'}]})}})
  decisionMutation.mockResolvedValue({data:{data:{}}})
  render(<MemoryRouter><DecisionPlatform role="Brand" mode="valuation" recordKind="sponsorship"/></MemoryRouter>)
  await userEvent.type(await screen.findByLabelText('记录名称'),'意向登记')
  const select=screen.getByLabelText('补充明细（选填）')
  await userEvent.selectOptions(select,'投入拆分与估值依据')
  await userEvent.type(screen.getByLabelText('现金投入（元）'),'0')
  await userEvent.selectOptions(select,'交付与凭证')
  await userEvent.type(screen.getByLabelText('权益交付'),'舞台背景露出')
  await userEvent.selectOptions(select,'')
  expect(screen.queryByLabelText('权益交付')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button',{name:'保存测算记录'}))
  expect(decisionMutation).toHaveBeenCalledWith('records',expect.objectContaining({payload:{cash_investment:0,deliverables:'舞台背景露出'}}),expect.any(String))
})

it('retries failed data and shows honest empty state', async () => {
  getDecisionWorkspace.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ data: { data: data() } })
  renderPage()
  await userEvent.click(await screen.findByRole('button', { name: '重试' }))
  expect(await screen.findByText('暂无已授权项目')).toBeInTheDocument()
})

it('shows annual wishes and public artist posts without leaking raw objects', async () => {
  getDecisionWorkspace.mockResolvedValue({ data: { data: data({ stream: [{
    id: 1, title: '新作品', artist_name: '艺人甲', payload: { content: '作品正文', post_type: 'work' }, comments: [],
  }], records: [{ id: 2, kind: 'wishlist', title: '年度心愿', status: 'pending',
    payload: { year: 2026, show_ids: [], note: '期待音乐现场' }, result: {}, revision: 1 }] }) } })
  const { container } = renderPage('Audience', 'plan')
  expect(await screen.findByText('年度心愿')).toBeInTheDocument()
  expect(screen.getByText('作品正文')).toBeInTheDocument()
  expect(container.textContent).not.toContain('[object Object]')
  expect(screen.getByRole('link', { name: '关注艺人与收藏演出' })).toHaveAttribute('href', '/collaboration')
})

it('shows real deadlines, per-project source summaries and registered connectors without records', async () => {
  vi.setSystemTime(new Date('2026-12-24T05:05:00Z'))
  getDecisionWorkspace.mockResolvedValue({ data: { data: data({ projects: [
    { id: 3, name: '年度演出', risks: [{ id: 17, title: '已登记风险一' }] },
    { id: 4, name: '后续演出', risks: [{ id: 18, title: '已登记风险二' }] },
  ], calendar: [{
    project_id: 3, title: '年度演出', date: '2026-12-31', application_due: '2026-11-01', permit_due: '2026-12-17', stage: 'approval',
  }], source_status: { weather: '待配置真实天气来源' } }) } })
  getCalendarProjectData.mockImplementation(async id => ({ data: { data: id === 3 ? {
    project_id: 3, record_count: 225, verified_count: 0, pending_count: 225,
    sources: [{ source_id: 7, source_name: '主办方资料', record_count: 225, verified_count: 0, pending_count: 225,
      excerpts: [{ record_id: 10, content: '场馆合同待核验', source_uri: 'https://example.org/venue', status: 'pending', matched_keywords: ['曲靖'] }] }],
    excluded_sources: [{ source_id: 19, source_name: '高德地图', kind: 'amap', source_status: 'active' }],
  } : { project_id: 4, sources: [], excluded_sources: [] } } }))
  getProjectWeatherForecast.mockImplementation(async id => ({ data: { data: id === 3 ? {
    project_id: id, status: 'ready', city: '曲靖', location: '云南省 · 曲靖', schedule_date: '2026-12-31', event_day_available: false,
    source_url: 'https://www.qweather.com/weather/qujing.html', updated_at: '2026-12-24T13:05+08:00',
    daily: [{ date: '2026-12-24', text_day: '晴', text_night: '多云', temp_min: 6, temp_max: 17, wind_scale_day: '3', humidity: 60 }],
  } : { project_id: id, status: 'needs_city', daily: [] } } }))
  renderPage('Organizer', 'calendar')
  const month = within(await screen.findByRole('table', { name: '项目月历' }))
  const show = month.getByRole('button', { name: '查看 2026-12-31 详情' })
  expect(show.closest('td')).toHaveTextContent('演出日')
  expect(month.getByRole('button', { name: '查看 2026-12-17 详情' }).closest('td')).toHaveTextContent('批文最晚')
  expect(await screen.findByText('共 225 条 · 已核验 0 条 · 待核验 225 条')).toBeInTheDocument()
  expect(screen.getByText('高德地图')).toBeInTheDocument()
  const forecast = await month.findByRole('button', { name: '查看 2026-12-24 详情' })
  expect(forecast.closest('td')).toHaveTextContent('晴 · 6–17 ℃')
  expect(screen.getByText(/白天 晴 · 夜间 多云/)).toBeInTheDocument()
  expect(screen.getByText('演出日不在当前预报窗口内，以上不代表演出当日天气。')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '和风天气' })).toHaveAttribute('href', 'https://www.qweather.com/weather/qujing.html')
  await userEvent.click(screen.getByRole('button', { name: '上个月' }))
  expect(month.getByText('2026 年 11 月')).toBeInTheDocument()
  const deadline = month.getByRole('button', { name: '查看 2026-11-01 详情' })
  expect(deadline.closest('td')).toHaveTextContent('报批截止')
  await userEvent.click(deadline)
  expect(screen.getByText('2026-11-01 · 日期详情')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '跳到演出月' }))
  expect(screen.getByText('2026-12-31 · 日期详情')).toBeInTheDocument()
  expect(screen.getByText('已启用 · 暂无当前项目可用记录')).toBeInTheDocument()
  expect(screen.queryByText('待配置真实天气来源')).not.toBeInTheDocument()
  await userEvent.click(screen.getByText('主办方资料'))
  expect(screen.getByText('场馆合同待核验')).toBeVisible()
  expect(screen.getByText(/命中关键词：曲靖/)).toBeVisible()
  expect(screen.getByRole('link', { name: '查看来源' })).toHaveAttribute('href', 'https://example.org/venue')
  expect(screen.queryByText('已登记风险二')).not.toBeInTheDocument()
  const signal = getCalendarProjectData.mock.calls[0][1]
  await userEvent.selectOptions(screen.getByLabelText('当前授权项目'), '4')
  expect(await screen.findByText('当前项目档期待确认，暂不生成报批倒排。')).toBeInTheDocument()
  expect(signal.aborted).toBe(true)
  expect(getCalendarProjectData).toHaveBeenLastCalledWith(4, expect.anything())
  expect(getProjectWeatherForecast).toHaveBeenLastCalledWith(4, expect.anything())
  expect(await screen.findByText('暂无记录。补齐项目城市后可查看预报。')).toBeInTheDocument()
  expect(screen.queryByText('晴 · 6–17 ℃')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '查看 2026-12-31 详情' })).not.toBeInTheDocument()
  expect(screen.queryByText('主办方资料')).not.toBeInTheDocument()
  expect(screen.queryByText('已登记风险一')).not.toBeInTheDocument()
  expect(screen.getByText('已登记风险二')).toBeInTheDocument()
})

it('prefills saved actual settlement and edits city with its revision', async () => {
  getDecisionWorkspace.mockResolvedValue({ data: { data: data({ projects: [{
    id: 3, name: '结算项目', reports: [], actuals: { actual_revenue: 120000, actual_cost: 90000,
      actual_attendance: 500, status: 'pending', notes: '银行结算' },
  }] }) } })
  renderPage('Organizer', 'review')
  expect(await screen.findByLabelText('实际净收入（元）')).toHaveValue(120000)
  expect(screen.getByLabelText('实际结算来源与归因')).toHaveValue('银行结算')
})

it('shows private upcoming reminders and verified city growth', async () => {
  getDecisionWorkspace.mockResolvedValue({ data: { data: data({ reminders: [{
    show_id: 2, title: '心愿演出', date: '2026-12-01', days_remaining: 5,
  }] }) } })
  renderPage('Audience', 'plan')
  expect(await screen.findByText(/心愿演出.*5 天/)).toBeInTheDocument()
})

it('keeps one record identity when retrying after a lost save response', async () => {
  getDecisionWorkspace.mockResolvedValue({ data: { data: data({ projects: [{ id: 3, name: '项目' }] }) } })
  decisionMutation.mockRejectedValueOnce(new Error('连接中断')).mockResolvedValueOnce({})
  renderPage('Brand', 'valuation')
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('记录名称'), '幂等权益')
  await user.click(screen.getByRole('button', { name: '保存测算记录' }))
  await screen.findByRole('alert')
  await user.click(screen.getByRole('button', { name: '保存测算记录' }))
  expect(decisionMutation.mock.calls[0][1].record_key).toBe(decisionMutation.mock.calls[1][1].record_key)
  expect(decisionMutation.mock.calls[0][2]).toBe(decisionMutation.mock.calls[1][2])
})

const proposal = {
  ...config, catalog_version: 'v5-proposal-1',
  dimensions: [{ key: 'demand', label: '票房需求', metric: 'expected_occupancy', method: 'linear_high',
    category: 'income', weight: 1, max_score: 10, floor: 0, ceiling: 1, source: '平台建议' }],
  conditions: [], risk_categories: [{ key: 'demand', label: '需求票房', verification: '核验预售凭证', action: '需求预案' }],
  auxiliary_models: { brand_match: { label: '品牌匹配', max_total: 100, source: '平台建议',
    criteria: [{ key: 'target_coverage', metric: 'target_coverage', label: '目标受众覆盖', weight: 1,
      max_score: 10, method: 'linear_high', floor: 0, ceiling: 1, source: '平台建议' }] } },
}
const proposalData = () => data({ catalog: { config: proposal, name: '完整建议包', source: '平台建议',
  notice: '默认待核验', metrics: { expected_occupancy: '预计上座率' } }, rules: [{ id: 2, version_no: 1,
  name: '建议包', status: 'pending', config: proposal }], projects: [{ id: 3, name: '授权项目', reports: [], evidences: [] }] })

it('loads complete proposed catalog and saves editable normalization as pending', async () => {
  getDecisionWorkspace.mockResolvedValue({ data: { data: proposalData() } })
  decisionMutation.mockResolvedValue({})
  renderPage()
  const user = userEvent.setup()
  await user.click(await screen.findByText('规则版本与评分配置'))
  await user.click(screen.getByRole('button', { name: '载入完整建议包' }))
  expect(screen.getByText('需求票房 · 核验预售凭证 · 需求预案')).toBeInTheDocument()
  await user.clear(screen.getByLabelText('维度1上界'))
  await user.type(screen.getByLabelText('维度1上界'), '2')
  await user.click(screen.getByRole('button', { name: '保存新规则版本' }))
  expect(decisionMutation).toHaveBeenCalledWith('rules', expect.objectContaining({
    reviewed: false, config: expect.objectContaining({ dimensions: [expect.objectContaining({ ceiling: 2 })] }),
  }), expect.any(String))
})

it('generates automatic report without manual score overrides', async () => {
  getDecisionWorkspace.mockResolvedValue({ data: { data: proposalData() } })
  decisionMutation.mockResolvedValue({})
  renderPage()
  const user = userEvent.setup()
  expect(await screen.findByLabelText('评分方式')).toHaveValue('auto')
  expect(screen.queryByLabelText('评分票房需求')).not.toBeInTheDocument()
  await user.type(screen.getByLabelText('总成本（元）'), '400000')
  await user.click(screen.getByRole('button', { name: '生成并保存报告' }))
  expect(decisionMutation).toHaveBeenCalledWith('report/3', expect.objectContaining({
    inputs: expect.objectContaining({ scoring_mode: 'auto', total_cost: 400000, scores: {} }),
  }), expect.any(String))
})

it('saves auxiliary model inputs and explains the saved scoring snapshot', async () => {
  const item = proposalData()
  item.records = [{ id: 8, title: '已存匹配', kind: 'brand_match', status: 'pending', revision: 1, payload: {
    rule_version_id: 2, metrics: { target_coverage: .8 }, model_snapshot: proposal.auxiliary_models.brand_match,
    source: '受众样本', evidence_ids: [],
  }, result: { value: 80, max: 100, missing: [], source: '受众样本', rule_version_id: 2,
    dimensions: [{ key: 'target_coverage', label: '目标受众覆盖', raw_value: .8, score: 8, max_score: 10,
      weight: 1, contribution: 80, formula: '线性归一' }] } }]
  getDecisionWorkspace.mockResolvedValue({ data: { data: item } })
  decisionMutation.mockResolvedValue({})
  const { container } = renderPage('Brand', 'valuation')
  const user = userEvent.setup()
  await user.selectOptions(await screen.findByLabelText('记录类型'), 'brand_match')
  await user.type(screen.getByLabelText('记录名称'), '品牌评分')
  await user.selectOptions(screen.getByLabelText('辅助评分规则版本'), '2')
  await user.type(screen.getByLabelText('目标受众覆盖（0–1）'), '.75')
  await user.type(screen.getByLabelText('指标来源与参考基准'), '调研样本')
  await user.click(screen.getByRole('button', { name: '保存测算记录' }))
  expect(decisionMutation).toHaveBeenCalledWith('records', expect.objectContaining({ kind: 'brand_match',
    project_id: 3, payload: expect.objectContaining({ rule_version_id: 2, metrics: { target_coverage: .75 }, source: '调研样本' }),
  }), expect.any(String))
  expect(screen.getByText('80 / 100')).toBeInTheDocument()
  expect(container.textContent).not.toContain('[object Object]')
  await user.click(screen.getByRole('button', { name: '编辑' }))
  expect(screen.getByLabelText('目标受众覆盖（0–1）')).toHaveValue(.8)
})
