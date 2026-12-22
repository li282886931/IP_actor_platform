import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import Artist from './Artist'
import { searchArtist } from '../api'

vi.mock('../api', () => ({
  searchArtist: vi.fn(),
}))

describe('Artist', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('shows sourced rankings and does not represent missing metrics as measured zeroes', async () => {
    searchArtist.mockResolvedValue({ data: { data: [{
      id: 8, name: '排名乐队', heat_score: 0, fan_count: '0', risk_level: 0, profile: {
        public_ranking: { kind: 'band', rank: 3, as_of: '2026-12-01', source_url: 'https://example.org/chart' },
        public_references: [{ title: '巡演公告', source_url: 'https://example.org/notice' }],
      },
    }] } })
    const user = userEvent.setup()
    render(<Artist />)
    await user.type(screen.getByPlaceholderText(/周杰伦/), '排名乐队')
    await user.click(await screen.findByRole('button', { name: '选择 排名乐队' }))
    expect(screen.getByText(/乐队 · 第 3 名/)).toHaveTextContent('待核验')
    expect(screen.getByRole('link', { name: '原始榜单' })).toHaveAttribute('href', 'https://example.org/chart')
    expect(screen.getAllByText('暂无记录')).toHaveLength(3)
    expect(screen.queryByText('演出建议')).not.toBeInTheDocument()
  })

  it('shows a visible error when artist search fails', async () => {
    searchArtist.mockRejectedValue(new Error('offline'))
    const user = userEvent.setup()

    render(<Artist />)

    await user.type(screen.getByPlaceholderText(/周杰伦/), '周杰伦')
    await user.click(screen.getByRole('button', { name: /查询热度/ }))

    expect(await screen.findByText('艺人数据查询失败')).toBeInTheDocument()
  })

  it('shows fuzzy artist suggestions and selects one from the dropdown', async () => {
    searchArtist.mockResolvedValue({
      data: {
        data: [
          { id: 1, name: '周杰伦', tags: '华语流行', heat_score: 96, fan_count: '9000万', risk_level: 1 },
          { id: 2, name: '周深', tags: 'OST', heat_score: 88, fan_count: '3000万', risk_level: 1 },
        ],
      },
    })
    const user = userEvent.setup()

    render(<Artist />)

    await user.type(screen.getByPlaceholderText(/周杰伦/), '周')

    expect(await screen.findByRole('listbox', { name: '艺人搜索建议' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '选择 周杰伦' }))

    await waitFor(() => {
      expect(screen.getByDisplayValue('周杰伦')).toBeInTheDocument()
    })
    expect(screen.getByText('华语流行')).toBeInTheDocument()
    expect(screen.queryByRole('listbox', { name: '艺人搜索建议' })).not.toBeInTheDocument()
  })
})
