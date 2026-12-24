import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import AdminWorkspace from './AdminWorkspace'
import BusinessWorkspace from './BusinessWorkspace'
import BrandWorkspace from './BrandWorkspace'
import BrandAudience from './BrandAudience'
import GovernmentWorkspace from './GovernmentWorkspace'
import AudienceWorkspace from './AudienceWorkspace'
import InvestorWorkspace from './InvestorWorkspace'
import ArtistWorkspace from './ArtistWorkspace'
import { getAdminWorkspace, getBrandWorkspace, getBrandAudience, getAudienceWorkspace } from '../api'
import { collaborationMutation } from '../collaborationApi'

vi.mock('../collaborationApi', () => ({ collaborationMutation: vi.fn(), getCollaboration: vi.fn(), getCollaborationHistory: vi.fn() }))

const payload = { projects: [
  { id: 1, name: '上海现场', city: '上海', artist_name: '甲', evidence: { total: 1, pending: 1 }, risks: [], gates: [], facts: [] },
  { id: 2, name: '北京现场', city: '北京', artist_name: '乙', evidence: { total: 0, pending: 0 }, risks: [], gates: [], facts: [] },
], personal: { tasks: [{ id: 1, title: '我的核验', status: 'pending' }], notifications: [{ id: 1, title: '我的消息', status: 'unread' }] },
  summary: { users: 0, projects: 2, sources: 0, quality_issues: 0 }, sources: [], jobs: [], venues: [],
  shows: [{ id: 1, title: '上海演出', city: '上海', artist_name: '甲' }, { id: 2, title: '北京演出', city: '北京', artist_name: '乙' }],
  reservations: [{ id: 3, show: { id: 1, title: '我的预约现场', city: '上海' } }],
}
vi.mock('../api', () => ({
  getAdminWorkspace: vi.fn(async () => ({ data: { data: payload } })),
  getBusinessWorkspace: vi.fn(async () => ({ data: { data: payload } })),
  getBrandWorkspace: vi.fn(async () => ({ data: { data: payload } })),
  getBrandAudience: vi.fn(),
  getGovernmentWorkspace: vi.fn(async () => ({ data: { data: payload } })),
  getAudienceWorkspace: vi.fn(async () => ({ data: { data: payload } })),
  getAudienceDemand: vi.fn(async () => ({ data: { data: { artists: [], cities: [], ranking: [], total_intents: 0, total_artists: 0 } } })),
  submitAudienceDemand: vi.fn(),
  getInvestorWorkspace: vi.fn(async () => ({ data: { data: payload } })),
  getArtistWorkspace: vi.fn(async () => ({ data: { data: payload } })),
}))
afterEach(() => { cleanup(); vi.clearAllMocks() })
const mount = element => render(<MemoryRouter>{element}</MemoryRouter>)

it.each([
  [AdminWorkspace, '平台管理工作台'], [BusinessWorkspace, '主办方经营工作台'],
  [BrandWorkspace, '品牌合作工作台'], [GovernmentWorkspace, '城市文旅工作台'], [AudienceWorkspace, '我的现场'],
  [InvestorWorkspace, '投资评估概览'], [ArtistWorkspace, '我的演出工作台'],
])('renders a distinct homepage with personal inbox', async (Component, title) => {
  mount(<Component />)
  expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
  expect(screen.getByText('我的核验')).toBeInTheDocument()
  expect(screen.getByText('我的消息')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: '工作流程' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '待我处理 · 1' })).toBeInTheDocument()
  const tasks = screen.getByRole('heading', { name: '我的待办与消息' }).closest('section')
  expect(tasks.previousElementSibling).toHaveClass('page-lead')
})

it('filters government projects by city and distinguishes impact from attendance', async () => {
  mount(<GovernmentWorkspace mode="impact" />)
  await screen.findByText('上海现场')
  await userEvent.selectOptions(screen.getByLabelText('选择城市'), '上海')
  expect(screen.queryByText('北京现场')).not.toBeInTheDocument()
  expect(screen.getByText(/消费金额.*待接入/)).toBeInTheDocument()
})

it('changes brand evidence requirements without inventing ROI', async () => {
  mount(<BrandWorkspace mode="opportunities" />)
  await screen.findByText(/上海现场/)
  await userEvent.selectOptions(screen.getByLabelText('合作目标'), 'conversion')
  expect(screen.getByText(/转化归因.*核销/)).toBeInTheDocument()
  expect(screen.queryByText('3.8')).not.toBeInTheDocument()
})

it('shows audience-declared city demand rather than artist search or sales',async()=>{
  getBrandAudience.mockResolvedValueOnce({data:{data:{month:'2026-12',people:2,intents:3,cities:[{city:'杭州',people:2,intents:3}]}}})
  mount(<BrandAudience/>)
  expect(await screen.findByText('杭州')).toBeInTheDocument()
  expect(screen.getByText(/2 位观众登记了 3 条意向/)).toBeInTheDocument()
  expect(screen.queryByText('艺人查询')).not.toBeInTheDocument()
  expect(screen.getByLabelText('意向观演月份')).toHaveValue('2026-12')
})

it('saves a single authorized brand candidate and filters the server-confirmed list', async () => {
  getBrandWorkspace.mockResolvedValueOnce({data:{data:payload}})
    .mockResolvedValueOnce({data:{data:{...payload,favorites:[{project_id:1,revision:1}]}}})
  collaborationMutation.mockResolvedValueOnce({})
  mount(<BrandWorkspace mode="opportunities" />)
  const candidate = await screen.findByText(/上海现场/)
  await userEvent.click(within(candidate.closest('article')).getByRole('button',{name:'收藏候选'}))
  expect(collaborationMutation).toHaveBeenCalledWith('personal',{
    type:'favorite',record_key:'project:1',payload:{target_type:'project',target_id:'1'},
  },expect.any(String))
  await userEvent.click(await screen.findByRole('checkbox',{name:'只看收藏'}))
  expect(screen.getByText(/上海现场/)).toBeVisible()
  expect(screen.queryByText(/北京现场/)).not.toBeInTheDocument()
})

it('shows brand materials as a readable table with distinct file, page and CSV links', async () => {
  const facts = [
    {id:1,title:'艺人部分｜黄子弘凡',source:'budget-import:winter-voice-20261209:long-key',status:'pending'},
    {id:2,title:'报价单',source:'https://files.example.org/quote.PDF?version=2',status:'verified'},
    {id:3,title:'公告',source:'https://example.org/news/item',status:'pending'},
    {id:4,title:'=表达式',source:'javascript:alert(1)',status:'pending'},
  ]
  getBrandWorkspace.mockResolvedValueOnce({data:{data:{...payload,projects:[{...payload.projects[0],facts}]}}})
  mount(<BrandWorkspace mode="opportunities" />)
  const candidate = await screen.findByText(/上海现场/)
  const card=within(candidate.closest('article'))
  expect(card.getByRole('link',{name:'填写合作需求'})).toHaveAttribute('href','/workbench/BR03?project='+payload.projects[0].id)
  await userEvent.click(card.getByText('展开权益与资料来源'))
  const table=screen.getByRole('table',{name:'项目资料清单'})
  expect(table).toHaveTextContent('艺人部分')
  expect(screen.getByRole('rowheader',{name:'黄子弘凡'}).closest('tr')).toHaveTextContent('预算表导入待核验暂无原文件')
  expect(screen.queryByText(/long-key|javascript:/)).not.toBeInTheDocument()
  expect(screen.getByRole('link',{name:'下载原文件'})).toHaveAttribute('href',facts[1].source)
  expect(screen.getByRole('link',{name:'查看来源网页'})).toHaveAttribute('href',facts[2].source)
  const list=screen.getByRole('link',{name:'下载资料清单（CSV）'})
  expect(list).toHaveAttribute('download','上海现场-资料清单.csv')
  expect(decodeURIComponent(list.getAttribute('href'))).toContain('预算表导入')
  expect(decodeURIComponent(list.getAttribute('href'))).toContain("'=表达式")
})

it('filters by real rights quotes and displays a structured rights checklist', async () => {
  getBrandWorkspace.mockResolvedValueOnce({data:{data:{...payload,projects:payload.projects.map((p,index)=>({...p,
    rights:[{id:p.id,title:'现场权益',rights_type:'现场',amount:index ? null : 0,status:'shared',
      checklist:index ? [] : [{name:'品牌灯箱',placement:'入口',quantity:2,frequency:1,delivery_date:'2027-01-01'}]}],
  }))}}})
  mount(<BrandWorkspace mode="opportunities" />)
  await userEvent.type(await screen.findByLabelText('预算上限（元）'), '0')
  await userEvent.selectOptions(screen.getByLabelText('权益类型'), '现场')
  expect(screen.queryByText(/北京现场/)).not.toBeInTheDocument()
  await userEvent.click(within(screen.getByText(/上海现场/).closest('article')).getByText('展开权益与资料来源'))
  expect(screen.getByRole('table',{name:'权益交付清单'})).toHaveTextContent('品牌灯箱')
})

it('does not offer a file or list download for an empty brand project',async()=>{
  mount(<BrandWorkspace mode="opportunities" />)
  const candidate=await screen.findByText(/上海现场/)
  await userEvent.click(within(candidate.closest('article')).getByText('展开权益与资料来源'))
  expect(screen.getAllByText('暂无记录').length).toBeGreaterThan(0)
  expect(screen.queryByRole('link',{name:/下载/})).not.toBeInTheDocument()
})

it('searches audience discovery and lists only owned reservations', async () => {
  const view = mount(<AudienceWorkspace mode="discover" />)
  await screen.findByText('上海演出')
  await userEvent.type(screen.getByLabelText('搜索演出、艺人或城市'), '北京')
  expect(screen.queryByText('上海演出')).not.toBeInTheDocument()
  expect(screen.getByText('北京演出')).toBeInTheDocument()
  view.unmount()
  mount(<AudienceWorkspace mode="reservations" />)
  expect(await screen.findByText('我的预约现场')).toBeInTheDocument()
  expect(screen.getByText(/预约登记.*购票/)).toBeInTheDocument()
})

it('retries failed workspace requests', async () => {
  getBrandWorkspace.mockRejectedValueOnce(new Error('offline'))
  mount(<BrandWorkspace />)
  await screen.findByText('工作台加载失败，请重试。')
  await userEvent.click(screen.getByRole('button', { name: '重试' }))
  expect(await screen.findByRole('heading', { name: '品牌合作工作台' })).toBeInTheDocument()
})
it('explains workspace permission failures without claiming data is absent', async () => {
  getBrandWorkspace.mockRejectedValueOnce({ response: { status: 403 } })
  mount(<BrandWorkspace />)
  expect(await screen.findByText('当前账号没有查看工作台的权限，请联系管理员。')).toBeInTheDocument()
  expect(screen.queryByText(/不可用/)).not.toBeInTheDocument()
})
it('shows cancelled reservation status on the existing audience page', async () => {
  getAudienceWorkspace.mockResolvedValueOnce({ data: { data: { ...payload, reservations: [{ id: 3, status: 'cancelled', show: { id: 1, title: '取消后的现场' } }] } } })
  mount(<AudienceWorkspace mode="reservations" />)
  expect(await screen.findByText('取消后的现场')).toBeInTheDocument()
  expect(screen.getByText('已取消登记')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '管理登记与查看历史' })).toHaveAttribute('href', '/collaboration')
})

it('keeps the admin overview compact when many collection jobs exist', async () => {
  getAdminWorkspace.mockResolvedValueOnce({ data: { data: { ...payload, jobs: Array.from({ length: 30 }, (_, i) => ({
    id: i, purpose: `任务${i}`, status: 'queued',
  })) } } })
  mount(<AdminWorkspace />)
  const recent = (await screen.findByRole('heading', { name: '近期采集任务' })).closest('section')
  expect(recent).toHaveTextContent('任务0')
  expect(screen.getByText('任务4')).toBeInTheDocument()
  expect(screen.queryByText('任务5')).not.toBeInTheDocument()
  expect(screen.getByText('共 30 项 · 展示最近 5 项')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '查看接入详情' })).toHaveAttribute('href', '/admin/data')
})
