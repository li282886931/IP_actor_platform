import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'
import Sidebar from './Sidebar'

afterEach(cleanup)
it('collapses to named icon links and restores the saved desktop preference',()=>{
  const show=()=>render(<MemoryRouter><Sidebar role="Brand"/></MemoryRouter>)
  const view=show()
  fireEvent.click(screen.getByRole('button',{name:'收起侧栏'}))
  expect(screen.getByRole('complementary')).toHaveAttribute('data-collapsed','true')
  expect(within(screen.getByRole('navigation',{name:'主导航'})).getByRole('link',{name:'品牌工作台'})).toHaveAttribute('title','品牌工作台')
  view.unmount();show()
  fireEvent.click(screen.getByRole('button',{name:'展开侧栏'}))
  expect(screen.getByRole('button',{name:'收起侧栏'})).toHaveAttribute('aria-expanded','true')
})
it.each([
  ['Admin', ['创建角色账号', '项目授权', '数据接入']],
  ['Organizer', ['经营工作台', '项目运营', '执行待办', '调查问卷', '艺人智策', 'AI 宣发', '决策风控', '复盘与增量', '日历与风险监测']],
  ['Brand', ['品牌工作台', '合作候选与证据', '受众洞察', 'AI 品宣', '品牌权益与效果', '日历与风险监测']],
  ['Government', ['城市工作台', '城市项目', '审批与安全', '文旅成效', '城市宣发', '资产与文旅成效', '日历与风险监测']],
  ['Audience', ['我的现场', '演出发现', '地区呼声榜', '我的预约', '艺人查询', '年度观演计划']],
  ['Investor', ['资方工作台', '项目评估', '资金与风险', '市场与艺人', '回报与止损', '日历与风险监测']],
])('provides independent desktop and mobile navigation for %s', (role, labels) => {
  render(<MemoryRouter><Sidebar role={role} /></MemoryRouter>)
  const navigation = within(screen.getByRole('navigation', { name: '主导航' }))
  expect(navigation.queryByText('完整工作区')).not.toBeInTheDocument()
  labels.forEach(label => expect(navigation.getByRole('link', { name: label })).toBeInTheDocument())
  if (role === 'Admin') {
    expect(navigation.getAllByRole('link')).toHaveLength(3)
    expect(navigation.getByRole('link', { name: '创建角色账号' })).toHaveAttribute('href', '/users')
    expect(navigation.getByRole('link', { name: '数据接入' })).toHaveAttribute('href', '/admin/data')
    const mobile = within(screen.getByRole('navigation', { name: '移动端主导航' }))
    expect(mobile.getAllByRole('link')).toHaveLength(3)
    expect(mobile.getByRole('link', { name: '项目授权' })).toHaveAttribute('href', '/admin/project-grants')
    expect(mobile.getByRole('link', { name: '创建账号' })).toHaveAttribute('href', '/users')
    expect(mobile.getByRole('link', { name: '数据接入' })).toHaveAttribute('href', '/admin/data')
    return
  }
  expect(navigation.queryByText('用户管理')).not.toBeInTheDocument()
  expect(navigation.queryByRole('link', { name: '项目授权' })).not.toBeInTheDocument()
  expect(navigation.getByRole('link', { name: '个人关注' })).toHaveAttribute('href', '/preferences')
  expect(navigation.getAllByRole('link').some(link => link.getAttribute('href') === '/collaboration')).toBe(true)
  const mobile = within(screen.getByRole('navigation', { name: '移动端主导航' }))
  expect(mobile.getAllByRole('link')).toHaveLength(labels.length + 2)
  expect(mobile.getByRole('link', { name: '协作' })).toHaveAttribute('href', '/collaboration')
})

it.each([
  ['/', '艺人工作台', '首页'],
  ['/workbench/A03', '艺人履约协作', '协作'],
  ['/workbench/A10?step=6', '演出机会', '机会'],
  ['/performer/profile', '动态与成长', '动态'],
])('keeps four artist destinations and highlights the parent from %s', (path, desktopCurrent, mobileCurrent) => {
  render(<MemoryRouter initialEntries={[path]}><Sidebar role="Artist" /></MemoryRouter>)
  const desktop = within(screen.getByRole('navigation', { name: '主导航' }))
  const mobile = within(screen.getByRole('navigation', { name: '移动端主导航' }))
  expect(desktop.getAllByRole('link').map(link => link.textContent)).toEqual(['艺人工作台', '艺人履约协作', '演出机会', '动态与成长'])
  expect(mobile.getAllByRole('link').map(link => link.textContent)).toEqual(['首页', '协作', '机会', '动态'])
  expect(desktop.getAllByRole('link', { current: 'page' })).toEqual([desktop.getByRole('link', { name: desktopCurrent })])
  expect(mobile.getAllByRole('link', { current: 'page' })).toEqual([mobile.getByRole('link', { name: mobileCurrent })])
})

it('uses a distinct icon for every brand menu item in both navigation layouts', () => {
  render(<MemoryRouter><Sidebar role="Brand" /></MemoryRouter>)
  const icons = name => within(screen.getByRole('navigation', { name }))
    .getAllByRole('link').map(link => link.querySelector('svg')?.innerHTML)
  const desktop = icons('主导航')
  expect(desktop).not.toContain(undefined)
  expect(new Set(desktop).size).toBe(desktop.length)
  expect(icons('移动端主导航')).toEqual(desktop)
})

it('uses a dedicated growth icon in both artist menus', () => {
  render(<MemoryRouter><Sidebar role="Artist" /></MemoryRouter>)
  const links = name => within(screen.getByRole('navigation', { name })).getAllByRole('link')
  const icon = link => link.querySelector('svg')?.innerHTML
  const desktop = links('主导航')
  const growth = icon(desktop.find(link => link.getAttribute('href') === '/performer/community'))
  expect(growth).toBeTruthy()
  expect(desktop.filter(link => icon(link) === growth)).toHaveLength(1)
  expect(icon(links('移动端主导航').find(link => link.getAttribute('href') === '/performer/community'))).toBe(growth)
})
