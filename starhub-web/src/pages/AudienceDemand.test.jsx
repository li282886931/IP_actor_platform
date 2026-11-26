import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AudienceWorkspace from './AudienceWorkspace'
import * as api from '../api'

vi.mock('../api', () => ({
  getAudienceWorkspace: vi.fn(),
  getAudienceDemand: vi.fn(),
  submitAudienceDemand: vi.fn(),
}))
vi.mock('../collaborationApi', () => ({ getCollaboration: vi.fn(async () => ({ data: { data: {} } })) }))
const empty = { city: '', month: '2026-12', ranking: [], artists: [{ id: 7, name: '艺人甲', tags: '流行' }],
  cities: ['成都', '北京'], total_intents: 0, total_artists: 0, source: '本站观众意向',
  updated_at: '2026-11-25T08:00:00+00:00' }
const rank = { rank: 1, artist_id: 7, artist_name: '艺人甲', tags: '流行', want_count: 18, new_7d: 3, wanted: false }
const mount = (mode = 'overview') => render(<MemoryRouter><AudienceWorkspace mode={mode} /></MemoryRouter>)
async function selectScope() {
  const city = await screen.findByLabelText('想看城市')
  await userEvent.type(city, '成都')
  await userEvent.click(screen.getByRole('button', { name: '查看榜单' }))
}
beforeEach(() => {
  api.getAudienceWorkspace.mockResolvedValue({ data: { data: { shows: [], reservations: [] } } })
  api.getAudienceDemand.mockResolvedValue({ data: { data: empty } })
  api.submitAudienceDemand.mockResolvedValue({ data: { data: { status: 'active' } } })
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

it.each(['overview', 'discover', 'demand'])('provides the board in audience %s mode without fabricated ranks', async mode => {
  mount(mode)
  expect(await screen.findByRole('heading', { name: '地区观众呼声榜' })).toBeInTheDocument()
  expect(await screen.findByText('请选择想看城市，查看当地观演意向。')).toBeInTheDocument()
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: '希望来我的城市' })).toBeDisabled()
})

it('queries city month and top limit and renders actual numbers with units', async () => {
  api.getAudienceDemand.mockImplementation(async params => ({ data: { data: {
    ...empty, city: params.city, ranking: params.city ? [rank] : [], total_intents: params.city ? 18 : 0,
    total_artists: params.city ? 1 : 0,
  } } }))
  mount('demand')
  await selectScope()
  fireEvent.change(screen.getByLabelText('观演月份'), { target: { value: '2026-12' } })
  await userEvent.selectOptions(screen.getByLabelText('榜单范围'), '100')
  await waitFor(() => expect(api.getAudienceDemand).toHaveBeenLastCalledWith({ city: '成都', month: '2026-12', limit: 100 }))
  const table = await screen.findByRole('table')
  expect(within(table).getByText('18 人')).toBeInTheDocument()
  expect(within(table).getByText('+3 人')).toBeInTheDocument()
  expect(screen.getByText(/本站观众意向/)).toBeInTheDocument()
  expect(screen.queryByText('[object Object]')).not.toBeInTheDocument()
})

it('submits and cancels the current accounts selected city month intention', async () => {
  let wanted = false
  api.getAudienceDemand.mockImplementation(async params => ({ data: { data: {
    ...empty, city: params.city, ranking: params.city ? [{ ...rank, wanted }] : [],
  } } }))
  api.submitAudienceDemand.mockImplementation(async () => { wanted = !wanted; return { data: { data: {} } } })
  mount('demand')
  await selectScope()
  await userEvent.selectOptions(screen.getByLabelText('想看艺人'), '7')
  await userEvent.click(screen.getByRole('button', { name: '希望来我的城市' }))
  expect(api.submitAudienceDemand).toHaveBeenCalledWith(expect.objectContaining({
    artist_id: 7, city: '成都', action: 'want', request_key: expect.any(String),
  }))
  await userEvent.click(await screen.findByRole('button', { name: '取消想看 · 艺人甲' }))
  expect(api.submitAudienceDemand).toHaveBeenLastCalledWith(expect.objectContaining({
    artist_id: 7, city: '成都', action: 'cancel', request_key: expect.any(String),
  }))
  expect(await screen.findByRole('button', { name: '我也想看 · 艺人甲' })).toBeInTheDocument()
})

it('keeps the chosen artist on write failure and allows retry', async () => {
  api.submitAudienceDemand.mockRejectedValueOnce({ response: { data: { detail: '请重新登录后提交' } } })
  mount('demand')
  await selectScope()
  await userEvent.selectOptions(screen.getByLabelText('想看艺人'), '7')
  await userEvent.click(screen.getByRole('button', { name: '希望来我的城市' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('请重新登录后提交')
  expect(screen.getByLabelText('想看艺人')).toHaveValue('7')
  await userEvent.click(screen.getByRole('button', { name: '希望来我的城市' }))
  await waitFor(() => expect(api.submitAudienceDemand).toHaveBeenCalledTimes(2))
})

it('shows an honest city empty state and recovers from board errors', async () => {
  mount('demand')
  await selectScope()
  expect(await screen.findByText('该城市、月份暂无有效想看意向。')).toBeInTheDocument()
  api.getAudienceDemand.mockRejectedValueOnce(new Error('offline'))
  await userEvent.click(screen.getByRole('button', { name: '刷新榜单' }))
  expect(await screen.findByText('榜单暂时无法更新，请重试。')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '刷新榜单' }))
  await waitFor(() => expect(screen.queryByText('榜单暂时无法更新，请重试。')).not.toBeInTheDocument())
})

it('does not mount the board in reservation mode', async () => {
  mount('reservations')
  await screen.findByRole('heading', { name: '我的预约' })
  expect(screen.queryByRole('heading', { name: '地区观众呼声榜' })).not.toBeInTheDocument()
  expect(api.getAudienceDemand).not.toHaveBeenCalled()
})

it('ignores an earlier cities late response after changing the selected city', async () => {
  let resolveOld
  api.getAudienceDemand.mockImplementation(params => params.city === '成都'
    ? new Promise(resolve => { resolveOld = resolve })
    : Promise.resolve({ data: { data: { ...empty, city: params.city, ranking: [] } } }))
  mount('demand')
  await selectScope()
  await userEvent.clear(screen.getByLabelText('想看城市'))
  await userEvent.type(screen.getByLabelText('想看城市'), '北京')
  await userEvent.click(screen.getByRole('button', { name: '查看榜单' }))
  await screen.findByText('该城市、月份暂无有效想看意向。')
  await act(async () => { resolveOld({ data: { data: { ...empty, city: '成都', ranking: [rank] } } }) })
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
  expect(screen.getByText(/北京 ·/)).toBeInTheDocument()
})

it('does not submit intentions for a past month', async () => {
  api.getAudienceDemand.mockImplementation(async params => ({ data: { data: {
    ...empty, city: params.city, ranking: params.city ? [rank] : [],
  } } }))
  mount('demand')
  await selectScope()
  fireEvent.change(screen.getByLabelText('观演月份'), { target: { value: '2020-01' } })
  await waitFor(() => expect(screen.getByRole('button', { name: '刷新榜单' })).toBeEnabled())
  await userEvent.selectOptions(screen.getByLabelText('想看艺人'), '7')
  expect(screen.getByRole('button', { name: '希望来我的城市' })).toBeDisabled()
  expect(screen.getByRole('button', { name: '我也想看 · 艺人甲' })).toBeDisabled()
  expect(api.submitAudienceDemand).not.toHaveBeenCalled()
})
