import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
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
    expect(screen.getByText(/乐队 · 采集顺位 3/)).toHaveTextContent('待核验')
    expect(screen.getByRole('link', { name: '原始榜单' })).toHaveAttribute('href', 'https://example.org/chart')
    expect(screen.getByText('参考热度').nextElementSibling).toHaveTextContent('暂无记录')
    expect(screen.getByText('粉丝规模参考').nextElementSibling).toHaveTextContent('暂无记录')
    expect(screen.getByText('历史风险参考').nextElementSibling).toHaveTextContent('暂无记录')
    expect(screen.queryByText('演出建议')).not.toBeInTheDocument()
  })

  it('shows an award as evidence without presenting its import order as a chart rank', async () => {
    searchArtist.mockResolvedValue({ data: { data: [{
      id: 12, name: '获奖乐队', heat_score: 0, fan_count: '0', risk_level: 0,
      profile: { public_ranking: { kind: 'band', rank: 7, period: '2026年第七届', signal: '年度突破乐队',
        source_url: 'https://example.org/awards' } },
    }] } })
    const user = userEvent.setup()
    render(<Artist />)
    await user.type(screen.getByPlaceholderText(/周杰伦/), '获奖乐队')
    expect(await screen.findByText('有公开来源')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '选择 获奖乐队' }))
    expect(screen.getByText(/年度突破乐队 · 2026年第七届/)).toHaveTextContent('待核验')
    expect(screen.getByRole('link', { name: '原始来源' })).toHaveAttribute('href', 'https://example.org/awards')
    expect(screen.queryByText(/第 7 名|采集顺位 7/)).not.toBeInTheDocument()
  })

  it('shows individual public source cards with formatted Markdown, HTML, structured data, and text', async () => {
    searchArtist.mockResolvedValue({ data: { data: [{
      id: 21, name: '陈奕迅', profile: { public_references: [
        { title: '巡演公告', source_url: 'https://example.org/notice', published_at: '2026-10-17',
          summary: '### 巡演信息\n\n| 城市 | 日期 |\n| --- | --- |\n| 香港 | 10月17日 |\n\n- **主办方公告**' },
        { title: '人物报道', source_url: 'javascript:alert(1)',
          summary: '<p onclick="alert(1)"><strong>人物简介</strong> <a href="javascript:alert(1)">无效链接</a></p><script>内部脚本</script>' },
        { title: '演出资料', source_url: 'https://example.org/show', summary: '{"职业":["歌手","演员"],"已确认":false}' },
        { title: '资讯摘要', source_url: 'https://example.org/news', summary: '公开活动资讯。\n可查看原文核对。' },
      ] },
    }] } })
    const user = userEvent.setup()
    render(<Artist />)
    await user.type(screen.getByPlaceholderText(/周杰伦/), '陈')
    await user.click(await screen.findByRole('button', { name: '选择 陈奕迅' }))

    const sources = within(screen.getByRole('region', { name: '公开来源与资料' }))
    const list = sources.getByRole('list', { name: '公开资料列表' })
    expect(list.children).toHaveLength(4)
    expect(sources.getByText('4 条公开资料')).toBeInTheDocument()
    const notice = within(list.children[0])
    expect(notice.getByText('待核验')).toBeVisible()
    expect(notice.getByText('发布：2026-10-17')).toBeVisible()
    expect(notice.getByRole('link', { name: '查看原文：巡演公告' })).toHaveAttribute('href', 'https://example.org/notice')
    const disclosure = notice.getByText('展开摘要').closest('details')
    expect(disclosure).not.toHaveAttribute('open')
    await user.click(notice.getByText('展开摘要'))
    expect(disclosure).toHaveAttribute('open')
    expect(notice.getByRole('heading', { name: '巡演信息' })).toBeVisible()
    expect(notice.getByRole('cell', { name: '香港' })).toBeVisible()
    expect(notice.getByText('主办方公告').tagName).toBe('STRONG')

    const article = within(list.children[1])
    expect(article.getByText('人物简介')).toBeVisible()
    expect(article.getByText('人物简介').parentElement).not.toHaveAttribute('onclick')
    expect(article.getByText('无效链接')).toBeVisible()
    expect(article.queryByRole('link')).not.toBeInTheDocument()
    expect(article.queryByText('内部脚本')).not.toBeInTheDocument()

    const show = within(list.children[2])
    expect(show.getByText('职业').tagName).toBe('DT')
    expect(show.getByText('歌手').closest('li')).toBeInTheDocument()
    expect(show.getByText('否')).toBeVisible()
    expect(within(list.children[3]).getByText('公开活动资讯。 可查看原文核对。')).toBeVisible()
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

  it('renders existing profile dimensions and preserves the evidence boundary', async () => {
    searchArtist.mockResolvedValue({ data: { data: [{ id: 2, name: '测试艺人', profile: {
      representative_works: ['甲作品', '乙作品'],
      market_positioning: '资料库中的定位',
      public_references: [
        { title: '公开演出公告', city: '杭州', performance: '春日音乐会', captured_at: '2026-12-08T09:00:00Z' },
        { title: '第二来源', city: '杭州' },
      ],
    } }] } })
    const user = userEvent.setup()
    render(<Artist />)
    await user.type(screen.getByPlaceholderText(/周杰伦/), '测试')
    await user.click(await screen.findByRole('button', { name: '选择 测试艺人' }))
    const details = within(screen.getByRole('region', { name: '艺人资料维度' }))
    expect(details.getByText('甲作品、乙作品')).toBeVisible()
    expect(details.getByText('资料库中的定位')).toBeVisible()
    expect(details.getByText('春日音乐会')).toBeVisible()
    expect(details.getByText('演出资料涉及城市').nextElementSibling).toHaveTextContent(/^杭州$/)
    expect(details.getByText('合作参考').nextElementSibling).toHaveTextContent('暂无记录')
    expect(details.getByText(/待核验/)).toBeVisible()
    expect(screen.getByText('采集：2026-12-08')).toBeVisible()
    expect(screen.queryByText('演出建议')).not.toBeInTheDocument()
  })
})
