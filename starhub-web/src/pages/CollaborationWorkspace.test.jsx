import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CollaborationWorkspace, { ProjectGrantWorkspace } from './CollaborationWorkspace'
import PersonalPreferences from './PersonalPreferences'
import * as api from '../collaborationApi'

vi.mock('../collaborationApi', () => ({ getCollaboration: vi.fn(), collaborationMutation: vi.fn(), getCollaborationHistory: vi.fn() }))
const base = { role: 'Organizer', projects: [{ id: 4, name: '成都演出', city: '成都', current_version_id: 6, versions: [{ id: 6, version_no: 2, financial_result: { profit: 300 } }] }], members: [{ id: 1, name: '主办人', group_code: 'Organizer' }, { id: 2, name: '品牌负责人', group_code: 'Brand' }], items: [], personal: [], focus: {}, notifications: [], reservations: [] }
const mount = (role = 'Organizer') => render(<MemoryRouter><CollaborationWorkspace role={role} currentUser={{ id: 1 }} /></MemoryRouter>)
base.grant_duties = {Organizer:['collaborate','finance','manage'], Brand:['collaborate']}
beforeEach(() => { api.getCollaboration.mockReset().mockResolvedValue({ data: { data: base } }); api.collaborationMutation.mockResolvedValue({}); api.getCollaborationHistory.mockResolvedValue({ data: { data: [] } }) })
afterEach(() => { cleanup(); vi.clearAllMocks() })
it('creates a versioned private invitation and selects an actual recipient', async () => {
  mount()
  await screen.findByText('发起协作')
  await userEvent.type(screen.getByLabelText('事项标题'), '合作邀请')
  await userEvent.selectOptions(screen.getByLabelText('授权项目'), '4')
  await userEvent.selectOptions(screen.getByLabelText('处理人'), '2')
  await userEvent.type(screen.getByLabelText('邀请目的'), '确认品牌合作')
  await userEvent.click(screen.getByRole('button', { name: '保存草稿' }))
  await waitFor(() => expect(api.collaborationMutation).toHaveBeenCalledWith('items', expect.objectContaining({ kind: 'invitation', project_id: 4, version_id: 6, recipient_id: 2, payload: { purpose: '确认品牌合作' } }), expect.any(String)))
})
it('preserves a rejected action note and refreshes on stale revision', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: { ...base, items: [{ id: 9, title: '交付验收', kind: 'task', status: 'submitted', revision: 3, owner_name: '主办人', recipient_name: '艺人', next_user_id: 1, actions: ['approve', 'return'], payload: { instructions: '上传材料' } }] } } })
  api.collaborationMutation.mockRejectedValue({ response: { status: 409, data: { detail: '事项已变化' } } })
  mount()
  await screen.findByText('交付验收')
  await userEvent.type(screen.getByLabelText('处理说明 · 交付验收'), '缺少现场凭证')
  await userEvent.click(screen.getByRole('button', { name: '退回补充' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('事项已变化')
  expect(screen.getByLabelText('处理说明 · 交付验收')).toHaveValue('缺少现场凭证')
  expect(api.collaborationMutation).toHaveBeenCalledWith('items/9/actions', expect.objectContaining({ action: 'return', revision: 3, note: '缺少现场凭证' }), expect.any(String))
})
it('reviews first-time profile requests from the administrator project grants page', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: { ...base, items: [{ id: 12, title: '新人建档', kind: 'profile_change', status: 'shared', revision: 2, actions: ['approve','return'], payload: { changes: { name: '新人' } } }] } } })
  render(<MemoryRouter><ProjectGrantWorkspace /></MemoryRouter>)
  await userEvent.click(await screen.findByRole('button', {name:'确认验收'}))
  expect(api.collaborationMutation).toHaveBeenCalledWith('items/12/actions',expect.objectContaining({action:'approve',revision:2}),expect.any(String))
})
it('requires a reason for returning and only renders allowed actions', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: { ...base, items: [{ id: 9, title: '资料核验', kind: 'profile_change', status: 'shared', revision: 1, actions: ['return'], payload: { changes: { name: '某艺人' } } }] } } })
  mount('Admin')
  await userEvent.click(await screen.findByRole('button', { name: '退回补充' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('请填写处理说明')
  expect(api.collaborationMutation).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: '确认验收' })).not.toBeInTheDocument()
  expect(screen.queryByText('[object Object]')).not.toBeInTheDocument()
})
it.each(['Admin', 'Organizer', 'Brand', 'Government', 'Investor', 'Artist', 'Audience'])('provides a dedicated workflow for %s', async role => {
  mount(role)
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(role === 'Audience' ? '收藏与预约' : /协作|授权/)
})
it('ranks authorized projects using personal focus', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: { ...base, focus: { cities: ['北京'] }, projects: [...base.projects, { id: 5, name: '北京演出', city: '北京' }] } } })
  mount()
  await screen.findByText('发起协作')
  const options = screen.getByLabelText('授权项目').querySelectorAll('option')
  expect(options[1]).toHaveTextContent('北京演出')
})
it('saves personal focus with its existing revision', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: { ...base, personal: [{ type: 'focus', record_key: 'default', revision: 2 }], focus: { cities: ['成都'] } } } })
  render(<MemoryRouter><PersonalPreferences role="Investor" /></MemoryRouter>)
  const field = await screen.findByLabelText('关注城市')
  await userEvent.clear(field); await userEvent.type(field, '北京、上海')
  await userEvent.click(screen.getByRole('button', { name: '保存关注设置' }))
  await waitFor(() => expect(api.collaborationMutation).toHaveBeenCalledWith('personal', expect.objectContaining({ revision: 2, type: 'focus', payload: expect.objectContaining({ cities: ['北京', '上海'] }) }), expect.any(String)))
})
it('cancels a reservation and marks an owned message read', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: { ...base, reservations: [{ id: 3, show_id: 7, status: 'registered' }], shows: [{ id: 7, title: '今晚演出' }], notifications: [{ id: 8, title: '演出变更', status: 'unread' }] } } })
  mount('Audience')
  await userEvent.click(await screen.findByRole('button', { name: '取消登记' }))
  expect(api.collaborationMutation).toHaveBeenCalledWith('reservations', { order_id: 3, action: 'cancel' }, expect.any(String))
  await userEvent.click(screen.getByRole('button', { name: '标记已读' }))
  expect(api.collaborationMutation).toHaveBeenCalledWith('notifications/8/read', {}, expect.any(String))
})
it('submits real proof identifiers with the execution result', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: { ...base, items: [{ id: 9, project_id: 4, title: '现场凭证', kind: 'task', status: 'in_progress', revision: 3, actions: ['submit'], payload: {} }] } } })
  mount('Artist')
  await userEvent.type(await screen.findByLabelText('处理说明 · 现场凭证'), '实际现场照片已上传')
  await userEvent.type(screen.getByLabelText('补交证明材料编号 · 现场凭证'), '12,13')
  await userEvent.click(screen.getByRole('button', { name: '提交结果' }))
  expect(api.collaborationMutation).toHaveBeenCalledWith('items/9/actions', expect.objectContaining({ payload: { evidence_ids: [12, 13] }, note: '实际现场照片已上传' }), expect.any(String))
})
it('compares saved finance values and displays missing versions without inventing returns', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: { ...base, projects: [{ ...base.projects[0], versions: [{ id: 6, version_no: 2, finance_result: { status: 'calculated', total_cost: 0, total_revenue: 1000, net_profit: 1000, funding_gap: 0, roi: 0 } }, { id: 7, version_no: 3, input_snapshot: {} }] }] } } })
  mount('Investor')
  await userEvent.selectOptions(await screen.findByLabelText('对照项目'), '4')
  await userEvent.selectOptions(screen.getByLabelText('版本一'), '6')
  await userEvent.selectOptions(screen.getByLabelText('版本二'), '7')
  expect(screen.getAllByText('¥0').length).toBe(2)
  expect(screen.getByText('0.00%')).toBeInTheDocument()
  expect(screen.getByText('当前版本未完成测算，无法评估回报。')).toBeInTheDocument()
})
it('edits a rights revision without carrying old confirmations into the request', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: { ...base, items: [{ id: 9, title: '权益修订', kind: 'rights', status: 'shared', revision: 3, actions: ['edit'], payload: { deliverables: '现场展位', due_date: '2026-12-01', acceptance: '凭证核验', confirmations: [1] } }] } } })
  mount()
  await userEvent.click(await screen.findByRole('button', { name: '修改草稿' }))
  await userEvent.type(screen.getByLabelText('权益修订 · 权益交付清单'), '和视频')
  await userEvent.click(screen.getByRole('button', { name: '保存修改' }))
  expect(api.collaborationMutation).toHaveBeenCalledWith('items/9/actions', expect.objectContaining({ revision: 3, action: 'edit', payload: { deliverables: '现场展位和视频', due_date: '2026-12-01', acceptance: '凭证核验' } }), expect.any(String))
})
it('uses a selected existing grant revision when updating project duties', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: { ...base, grants: [{ id: 10, project_id: 4, user_id: 2, revision: 3, duties: ['collaborate'], status: 'active' }], audit: [], artists: [], shows: [] } } })
  mount('Admin')
  await userEvent.selectOptions(await screen.findByLabelText('管理项目'), '4')
  await userEvent.selectOptions(screen.getByLabelText('授权账号'), '2')
  await userEvent.click(screen.getByRole('button', { name: '保存项目授权' }))
  expect(api.collaborationMutation).toHaveBeenCalledWith('grants', { project_id: 4, user_id: 2, revision: 3, duties: ['collaborate'] }, expect.any(String))
})

it('drops incompatible duties when switching to a brand account and submits collaboration only', async () => {
  mount('Admin')
  await userEvent.selectOptions(await screen.findByLabelText('管理项目'),'4')
  await userEvent.selectOptions(screen.getByLabelText('授权账号'),'1')
  await userEvent.click(screen.getByLabelText('财务与版本'))
  await userEvent.click(screen.getByLabelText('管理演出'))
  await userEvent.selectOptions(screen.getByLabelText('授权账号'),'2')
  expect(screen.getByLabelText('财务与版本')).toBeDisabled()
  expect(screen.getByLabelText('管理演出')).toBeDisabled()
  expect(screen.getByLabelText('参与协作')).toBeChecked()
  await userEvent.click(screen.getByLabelText('参与协作'))
  expect(screen.getByRole('button',{name:'保存项目授权'})).toBeDisabled()
  await userEvent.click(screen.getByLabelText('参与协作'))
  await userEvent.click(screen.getByRole('button',{name:'保存项目授权'}))
  expect(api.collaborationMutation).toHaveBeenCalledWith('grants',{project_id:4,user_id:2,duties:['collaborate']},expect.any(String))
})

it('loads the same account’s saved duties for each project and submits the selected project revision', async () => {
  const projects = [{id:4,name:'成都'}, {id:5,name:'北京'}]
  const grants = projects.map(({id},i)=>({id,project_id:id,user_id:1,status:'active',revision:i+2,duties:['collaborate',i?'manage':'finance']}))
  api.getCollaboration.mockResolvedValue({data:{data:{...base,projects,grants}}})
  mount('Admin')
  await userEvent.selectOptions(await screen.findByLabelText('管理项目'),'4')
  await userEvent.selectOptions(screen.getByLabelText('授权账号'),'1')
  expect(screen.getByLabelText('财务与版本')).toBeChecked()
  expect(screen.getByLabelText('管理演出')).not.toBeChecked()
  await userEvent.selectOptions(screen.getByLabelText('管理项目'),'5')
  expect(screen.getByLabelText('财务与版本')).not.toBeChecked()
  expect(screen.getByLabelText('管理演出')).toBeChecked()
  await userEvent.click(screen.getByRole('button',{name:'保存项目授权'}))
  expect(api.collaborationMutation).toHaveBeenCalledWith('grants',{project_id:5,user_id:1,revision:3,duties:['collaborate','manage']},expect.any(String))
})

it('paginates authorization records and revokes the selected record on the second page', async () => {
  const projects = Array.from({ length: 11 }, (_, i) => ({ id: i + 1, name: `演出项目 ${i + 1}` }))
  const grants = projects.map(p => ({ id: p.id + 20, project_id: p.id, user_id: 2, duties: ['collaborate'], revision: 2, status: 'active' }))
  const data = { ...base, projects, grants, members: [{ id: 2, group_code: 'Brand', account: 'brand_user' }] }
  api.getCollaboration
    .mockResolvedValueOnce({ data: { data } })
    .mockResolvedValueOnce({ data: { data: { ...data, grants: [...grants.slice(0, 10), { ...grants[10], status: 'revoked', revision: 3 }] } } })
  mount('Admin')
  const table = within(await screen.findByRole('table', { name: '授权记录' }))
  const pagination = within(screen.getByRole('navigation', { name: '授权记录分页' }))
  expect(table.getAllByRole('row')).toHaveLength(11)
  expect(table.queryByRole('rowheader', { name: '演出项目 11' })).not.toBeInTheDocument()
  expect(pagination.getByRole('button', { name: '上一页' })).toBeDisabled()
  await userEvent.click(pagination.getByRole('button', { name: '下一页' }))
  expect(table.getAllByRole('row')).toHaveLength(2)
  expect(pagination.getByText('共 11 条 · 第 2 / 2 页')).toBeInTheDocument()
  expect(pagination.getByRole('button', { name: '下一页' })).toBeDisabled()
  await userEvent.click(table.getByRole('button', { name: '撤销授权：演出项目 11 · brand_user' }))
  expect(await table.findByRole('cell', { name: '已撤销' })).toBeInTheDocument()
  expect(api.collaborationMutation).toHaveBeenCalledWith('grants/31/revoke', { revision: 2 }, expect.any(String))
  await userEvent.click(pagination.getByRole('button', { name: '上一页' }))
  expect(table.getByRole('rowheader', { name: '演出项目 1' })).toBeInTheDocument()
})

it('shows the available artist login and its bound profile before allowing a change', async () => {
  const member = { id: 2, group_code: 'Artist', name: '账号显示名', account: 'artist_login', artist_id: 15 }
  const data = { ...base, members: [member], artists: [{ id: 15, name: '当前艺人' }, { id: 16, name: '新艺人' }] }
  api.getCollaboration.mockResolvedValueOnce({ data: { data } })
    .mockResolvedValueOnce({ data: { data: { ...data, members: [{ ...member, artist_id: 16 }] } } })
  mount('Admin')
  const account = await screen.findByLabelText('艺人账号')
  expect(within(account).getByRole('option', { name: 'artist_login' })).toBeInTheDocument()
  expect(account).toHaveValue('2')
  const artist = screen.getByLabelText('艺人资料')
  const save = screen.getByRole('button', { name: '保存身份绑定' })
  expect(artist).toHaveValue('15')
  expect(save).toBeDisabled()
  await userEvent.selectOptions(artist, '16')
  await userEvent.click(save)
  expect(await screen.findByText('艺人身份已绑定。')).toBeInTheDocument()
  expect(api.collaborationMutation).toHaveBeenCalledWith('artist-binding', { user_id: 2, artist_id: 16 }, expect.any(String))
})

it('binds a matching public show to the project selected on the same row', async () => {
  const data = { ...base, projects: [{ id: 4, name: '成都演出', city: '成都', artist_id: 15 }, { id: 5, name: '其他项目' }],
    shows: [{ id: 8, title: '匹配演出', city: '成都', artist_id: 15 }, { id: 9, title: '异地演出', city: '上海', artist_id: 15 },
      { id: 10, title: '已关联其他项目', city: '成都', artist_id: 15, bound_project_id: 5 }] }
  api.getCollaboration.mockResolvedValueOnce({ data: { data } })
    .mockResolvedValueOnce({ data: { data: { ...data, shows: [{ ...data.shows[0], bound_project_id: 4 }] } } })
  mount('Admin')
  const project = await screen.findByLabelText('绑定项目')
  const show = screen.getByLabelText('公开演出')
  const save = screen.getByRole('button', { name: '绑定公开演出' })
  expect(show).toBeDisabled()
  await userEvent.selectOptions(project, '5')
  expect(screen.getByText('暂无记录。请先补齐项目的艺人和城市。')).toBeInTheDocument()
  await userEvent.selectOptions(project, '4')
  expect(within(show).getAllByRole('option').map(o => o.textContent)).toEqual(['请选择公开演出', '匹配演出'])
  await userEvent.selectOptions(show, '8')
  await userEvent.click(save)
  expect(await screen.findByText('公开演出已绑定至「成都演出」。')).toBeInTheDocument()
  expect(save).toBeDisabled()
  expect(api.collaborationMutation).toHaveBeenCalledWith('show-binding', { project_id: 4, show_id: 8, confirmed: true, changes: {} }, expect.any(String))
})
it('restores default focus using the current saved revision', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: { ...base, focus: { cities: ['北京'] }, personal: [{ type: 'focus', record_key: 'default', revision: 4 }] } } })
  render(<MemoryRouter><PersonalPreferences role="Organizer" /></MemoryRouter>)
  await userEvent.click(await screen.findByRole('button', { name: '恢复默认关注' }))
  expect(api.collaborationMutation).toHaveBeenCalledWith('personal', { type: 'focus', record_key: 'default', revision: 4, remove: true }, expect.any(String))
  await waitFor(() => expect(screen.getByLabelText('关注城市')).toHaveValue(''))
})

it.each([
  ['Organizer', true, true], ['Government', false, true], ['Investor', false, true], ['Brand', true, false],
])('shows only relevant collaboration preferences for %s', async (role, goals, risk) => {
  render(<MemoryRouter><PersonalPreferences role={role} /></MemoryRouter>)
  await screen.findByLabelText('关注城市')
  expect(Boolean(screen.queryByRole('group', { name: '合作目标' }))).toBe(goals)
  expect(Boolean(screen.queryByRole('group', { name: '关注风险级别' }))).toBe(risk)
  expect(screen.queryByLabelText('关注音乐类型')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '登记档期' })).not.toBeInTheDocument()
})

it('saves and resets brand fields without overwriting prior hidden preferences', async () => {
  const focus = { goals: ['互动'], cities: ['北京'], genres: ['摇滚'], risk_levels: ['high'] }
  const withFocus = (payload, revision) => ({ data: { data: { ...base, focus: payload, personal: [{ type: 'focus', payload, revision }] } } })
  api.getCollaboration.mockResolvedValueOnce(withFocus(focus, 2))
    .mockResolvedValueOnce(withFocus({ ...focus, goals: ['互动', '转化'] }, 3))
  render(<MemoryRouter><PersonalPreferences role="Brand" /></MemoryRouter>)
  await userEvent.click(await screen.findByRole('checkbox', { name: '转化' }))
  await userEvent.click(screen.getByRole('button', { name: '保存关注设置' }))
  expect(await screen.findByText('关注设置已保存')).toBeInTheDocument()
  expect(api.collaborationMutation).toHaveBeenCalledWith('personal', {
    type: 'focus', record_key: 'default', revision: 2, payload: { ...focus, goals: ['互动', '转化'] },
  }, expect.any(String))
  await userEvent.click(screen.getByRole('button', { name: '恢复默认关注' }))
  expect(await screen.findByText('已恢复当前角色的默认关注设置')).toBeInTheDocument()
  expect(api.collaborationMutation).toHaveBeenLastCalledWith('personal', {
    type: 'focus', record_key: 'default', revision: 3, payload: { genres: ['摇滚'], risk_levels: ['high'] },
  }, expect.any(String))
})

it('does not rank brand projects by a hidden risk preference', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: {
    ...base, focus: { risk_levels: ['high'] },
    projects: [...base.projects, { id: 5, name: '高风险项目', risk_level: 'high' }],
  } } })
  mount('Brand')
  const project = await screen.findByLabelText('授权项目')
  expect(project.options[1]).toHaveTextContent('成都演出')
})

it('lets a bound artist register a private unavailable period without a general preference form', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: { ...base, members: [{ id: 7, artist_id: 12 }] } } })
  render(<MemoryRouter><PersonalPreferences role="Artist" userId={7} /></MemoryRouter>)
  const start = await screen.findByLabelText('档期开始时间')
  expect(screen.queryByLabelText('关注城市')).not.toBeInTheDocument()
  expect(screen.queryByRole('group', { name: '合作目标' })).not.toBeInTheDocument()
  await userEvent.type(start, '2027-01-15T09:00')
  await userEvent.type(screen.getByLabelText('档期结束时间'), '2027-01-15T11:00')
  await userEvent.click(screen.getByRole('button', { name: '登记档期' }))
  expect(await screen.findByText('档期已登记')).toBeInTheDocument()
  expect(api.collaborationMutation).toHaveBeenCalledWith('personal', {
    type: 'availability', record_key: expect.any(String), payload: {
      start: new Date('2027-01-15T09:00').toISOString(), end: new Date('2027-01-15T11:00').toISOString(), note: '',
    },
  }, expect.any(String))
})

it('sends an unbound artist to their profile and a viewer to their existing favorites', async () => {
  api.getCollaboration.mockResolvedValue({ data: { data: { ...base, members: [{ id: 7, artist_id: null }] } } })
  const { rerender } = render(<MemoryRouter><PersonalPreferences role="Artist" userId={7} /></MemoryRouter>)
  expect(await screen.findByRole('link', { name: '前往我的资料' })).toHaveAttribute('href', '/performer/profile')
  expect(screen.queryByRole('button', { name: '登记档期' })).not.toBeInTheDocument()
  rerender(<MemoryRouter><PersonalPreferences role="Audience" /></MemoryRouter>)
  expect(screen.getByRole('link', { name: '前往收藏与预约' })).toHaveAttribute('href', '/collaboration')
  expect(screen.queryByLabelText('关注城市')).not.toBeInTheDocument()
})
