import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import LiveAnalysis from './LiveAnalysis'
import { agentChat, listAgentSources } from '../api'

vi.mock('../api', () => ({ agentChat: vi.fn(), listAgentSources: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('shows local activity scope and sources as candidates', async () => {
  listAgentSources.mockResolvedValue({ data: { data: [] } })
  agentChat.mockResolvedValue({ data: { data: { answer: '核验场馆和交管公告', local_public_activity: {
    title: '当地政务活动与公共管理措施',
    scope: { city: '杭州', venue: '测试场馆', performance: '2026-12-28' },
    message: '是否涉及项目须核对', review: '核对审批和交通限制', checked_on: '2026-12-21',
    references: [{ title: '交通管制公告', source_url: 'https://www.hangzhou.gov.cn/notice' }],
  } } } })
  const user = userEvent.setup()
  render(<LiveAnalysis projectId={3} />)
  await user.type(screen.getByLabelText('向智能体提问'), '档期风险')
  await user.click(screen.getByRole('button', { name: '询问智能体' }))
  const section = await screen.findByRole('region', { name: '当地政务活动与公共管理措施' })
  expect(section).toHaveTextContent('杭州 · 测试场馆 · 2026-12-28')
  expect(section).toHaveTextContent('待核验')
  expect(screen.getByRole('link', { name: '交通管制公告' })).toHaveAttribute('href', 'https://www.hangzhou.gov.cn/notice')
})

it('shows stored source usage without selecting a live connector', async () => {
  listAgentSources.mockResolvedValue({ data: { data: [] } })
  agentChat.mockResolvedValue({ data: { data: { answer: '请核验资料', answer_mode: 'ai', connected_data: {
    source_count: 1, record_count: 9, pending_count: 9,
    sources: [{ source_id: 1, source_name: '历史演出搜索', record_count: 9, pending_count: 9, omitted_excerpt_count: 5 }],
    excluded_sources: [{ source_id: 2, source_name: '火山搜索', reason: '暂无当前项目可使用的记录' }],
  } } } })
  const user = userEvent.setup()
  render(<LiveAnalysis projectId={3} />)
  await user.type(screen.getByLabelText('向智能体提问'), '分析项目')
  await user.click(screen.getByRole('button', { name: '询问智能体' }))
  expect(await screen.findByRole('region', { name: '已接入数据使用情况' })).toHaveTextContent('9 条适用记录')
  expect(screen.getByText('历史演出搜索')).toBeInTheDocument()
  await user.click(screen.getByText('未参与的来源及原因'))
  expect(screen.getByText('火山搜索：暂无当前项目可使用的记录')).toBeInTheDocument()
  expect(agentChat).toHaveBeenCalledWith(expect.objectContaining({ reads: [], use_ai: true }))
  expect(screen.getByText('大模型综合研判')).toBeInTheDocument()
})

it('reads selected MCP webpage and API sources and displays traceable pending evidence', async () => {
  listAgentSources.mockResolvedValue({ data: { data: [
    { id: 1, name: '公开资料', kind: 'mcp_web', status: 'ready', requires_url: true },
    { id: 2, name: '场馆查询', kind: 'agent_api', status: 'ready' },
  ] } })
  agentChat.mockResolvedValue({ data: { data: { answer: '依据 [1]，容量待核验。', readings: [{
    source_id: 2, source_name: '场馆查询', status: 'completed', source_uri: 'https://api.example.org/venues',
    captured_at: '2026-11-12T08:00:00Z', evidence_id: 10, excerpt: '容量：1800 人',
    content: '{"capacity":1800,"unit":"人"}',
  }] } } })
  const refresh = vi.fn()
  const user = userEvent.setup()
  render(<LiveAnalysis projectId={3} onEvidenceChanged={refresh} />)
  await user.click(await screen.findByLabelText('公开资料'))
  await user.type(screen.getByLabelText('网页地址 · 公开资料'), 'https://news.example.org/show')
  await user.click(screen.getByLabelText('场馆查询'))
  await user.type(screen.getByLabelText('向智能体提问'), '查阅来源')
  await user.click(screen.getByRole('button', { name: '询问智能体' }))
  await waitFor(() => expect(agentChat).toHaveBeenCalledWith({
    project_id: 3, message: '查阅来源', reads: [
      { source_id: 1, url: 'https://news.example.org/show' }, { source_id: 2 },
    ], use_ai: true,
  }))
  expect(await screen.findByText('容量：1800 人')).toBeInTheDocument()
  expect(screen.getByText('证据 #10 · 待人工核验')).toBeInTheDocument()
  expect(refresh).toHaveBeenCalled()
  expect(screen.queryByText('[object Object]')).not.toBeInTheDocument()
})

it('shows configuration gaps and handles request errors without getting stuck', async () => {
  listAgentSources.mockResolvedValue({ data: { data: [
    { id: 1, name: '未授权接口', kind: 'agent_api', status: 'unconfigured' },
  ] } })
  agentChat.mockRejectedValue(new Error('network'))
  const user = userEvent.setup()
  render(<LiveAnalysis projectId={3} />)
  expect(await screen.findByLabelText('未授权接口')).toBeDisabled()
  await user.type(screen.getByLabelText('向智能体提问'), '分析风险')
  await user.click(screen.getByRole('button', { name: '询问智能体' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('研判请求失败')
  expect(screen.getByRole('button', { name: '询问智能体' })).toBeEnabled()
  expect(screen.getByLabelText('向智能体提问')).toHaveValue('分析风险')
})

it('validates selected webpage addresses before sending a request', async () => {
  listAgentSources.mockResolvedValue({ data: { data: [
    { id: 1, name: '网页工具', kind: 'mcp_web', status: 'ready', requires_url: true },
  ] } })
  const user = userEvent.setup()
  render(<LiveAnalysis projectId={3} />)
  await user.click(await screen.findByLabelText('网页工具'))
  await user.type(screen.getByLabelText('向智能体提问'), '读取网页')
  await user.click(screen.getByRole('button', { name: '询问智能体' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('请填写')
  expect(agentChat).not.toHaveBeenCalled()
})
