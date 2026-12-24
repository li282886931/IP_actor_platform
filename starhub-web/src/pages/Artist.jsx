import { useRef, useState } from 'react'

import { searchArtist } from '../api'
import ArtistSourceContent, { sourceLink } from '../components/ArtistSourceContent'

const rankingNames = { solo: '个人艺人', band: '乐队', group: '音乐组合' }

function artistText(value) {
  if (Array.isArray(value)) return value.map(artistText).filter(Boolean).join('、')
  return typeof value === 'string' && value.trim() ? value.trim() : ''
}

function ArtistDimensions({ artist }) {
  const profile = artist.profile || {}
  const ranking = profile.public_ranking
  const unique = values => [...new Set(values.map(artistText).filter(Boolean))].join('、')
  const references = Array.isArray(profile.public_references) ? profile.public_references : []
  const cities = unique(references.map(item => item.city))
  const performances = unique(references.map(item => item.performance))
  const dimensions = [
    ['艺人类型', rankingNames[ranking?.kind]],
    ['年龄参考', artistText(profile.age)],
    ['职业与成员', unique([profile.occupations, profile.members])],
    ['代表作品', artistText(profile.representative_works)],
    ['市场定位', artistText(profile.market_positioning)],
    ['公开演出参考', unique([profile.touring_box_office_reference, performances])],
    ['演出资料涉及城市', cities],
    ['对标差异', artistText(profile.differentiation_with_zhao_yazhi)],
    ['合作参考', artistText(profile.cooperation_recommendation)],
  ]
  return <section className="panel artist-dimensions" aria-labelledby="artist-dimensions-title">
    <div className="artist-sources-heading">
      <h3 id="artist-dimensions-title">艺人资料维度</h3>
      <span>公开资料与既有调研记录 · 待核验</span>
    </div>
    <dl>{dimensions.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '暂无记录'}</dd></div>)}</dl>
  </section>
}

function ArtistSourceCard({ item }) {
  const url = sourceLink(item.source_url)
  const hasSummary = typeof item.summary === 'string' ? Boolean(item.summary.trim()) : item.summary != null
  const isLong = typeof item.summary !== 'string' || item.summary.length > 200 || item.summary.split('\n').length > 4

  return <li className="artist-source-card">
    <h4>{item.title || '未命名资料'}</h4>
    <div className="artist-source-meta">
      <span className="status-badge warning">待核验</span>
      {item.published_at && <span>发布：{item.published_at}</span>}
      {item.captured_at && <span>采集：{item.captured_at.slice(0, 10)}</span>}
    </div>
    {hasSummary && (isLong ? <details className="artist-source-disclosure">
      <summary><span className="artist-source-more">展开摘要</span><span className="artist-source-less">收起摘要</span></summary>
      <ArtistSourceContent value={item.summary} />
    </details> : <ArtistSourceContent value={item.summary} />)}
    {url && <a className="artist-source-link" href={url} target="_blank" rel="noreferrer"
      aria-label={item.title ? `查看原文：${item.title}` : undefined}>查看原文</a>}
  </li>
}

function PublicArtistSources({ profile }) {
  const ranking = profile?.public_ranking
  const references = profile?.public_references || []
  const update = profile?.public_collection
  if (!ranking && !references.length && !update) return null
  const rankingUrl = sourceLink(ranking?.source_url)
  const publicSignal = ranking?.signal
  return <section className="artist-sources" aria-labelledby="artist-sources-title">
    <div className="artist-sources-heading">
      <h3 id="artist-sources-title">公开来源与资料</h3>
      {references.length > 0 && <span>{references.length} 条公开资料</span>}
    </div>
    {ranking && <p className="artist-source-context">{rankingNames[ranking.kind]} · {publicSignal || `采集顺位 ${ranking.rank}`} · {ranking.period || `名单日期 ${ranking.as_of}`} · 待核验
      {rankingUrl && <> · <a href={rankingUrl} target="_blank" rel="noreferrer">{publicSignal ? '原始来源' : '原始榜单'}</a></>}
    </p>}
    {ranking?.methodology && <ArtistSourceContent value={ranking.methodology} />}
    {update && <p className="artist-source-context">最近检索：{update.checked_on} · 本次匹配 {update.matched_sources} 个来源</p>}
    {references.length ? <ul className="artist-source-grid" role="list" aria-label="公开资料列表">
      {references.map((item, index) => <ArtistSourceCard key={item.source_url || index} item={item} />)}
    </ul> : <p className="artist-source-context">暂无记录</p>}
  </section>
}

export default function Artist({ role = 'Organizer' }) {
  const [query, setQuery] = useState('')
  const [artist, setArtist] = useState(null)
  const [status, setStatus] = useState('idle')
  const [suggestions, setSuggestions] = useState([])
  const [isSuggestionOpen, setIsSuggestionOpen] = useState(false)
  const requestId = useRef(0)
  const ranked = Boolean(artist?.profile?.public_ranking)

  const handleQueryChange = async (event) => {
    const value = event.target.value
    const keyword = value.trim()
    const id = ++requestId.current
    setQuery(value)
    setStatus('idle')
    setSuggestions([])
    setIsSuggestionOpen(false)

    if (!keyword) {
      setArtist(null)
      return
    }

    try {
      const response = await searchArtist(keyword)
      if (id !== requestId.current) return
      setSuggestions(response.data.data || [])
      setIsSuggestionOpen(true)
    } catch {
      if (id !== requestId.current) return
      setSuggestions([])
      setIsSuggestionOpen(false)
    }
  }

  const handleSearch = async (event) => {
    event?.preventDefault()
    if (!query.trim()) return

    const id = ++requestId.current
    setIsSuggestionOpen(false)
    setStatus('loading')
    try {
      const response = await searchArtist(query.trim())
      if (id !== requestId.current) return
      const result = response.data.data?.[0] || null
      setArtist(result)
      setStatus(result ? 'success' : 'empty')
    } catch {
      if (id !== requestId.current) return
      setArtist(null)
      setStatus('error')
    }
  }

  const handleSelectSuggestion = (selectedArtist) => {
    requestId.current++
    setQuery(selectedArtist.name)
    setArtist(selectedArtist)
    setStatus('success')
    setSuggestions([])
    setIsSuggestionOpen(false)
  }

  return (
    <div className="page-stack">
      <section className="page-lead">
        <div>
          <span className="eyebrow">ARTIST INTELLIGENCE</span>
          <h2>{role === 'Audience' ? '查找你关注的艺人' : '艺人热度与风险洞察'}</h2>
          <p>通过公开热度、粉丝规模和风险等级辅助演出与合作决策。</p>
        </div>
      </section>

      <section className="panel artist-search-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">QUICK SEARCH</span>
            <h3>艺人查询</h3>
          </div>
          <span className="panel-note">支持艺人名称模糊搜索</span>
        </div>
        <form className="search-form" onSubmit={handleSearch} onKeyDown={event => {
          if (event.key === 'Escape' && status !== 'loading') {
            requestId.current++
            setIsSuggestionOpen(false)
          }
        }} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget) && status !== 'loading') {
            requestId.current++
            setIsSuggestionOpen(false)
          }
        }}>
          <label className="field grow suggestion-field">
            <span>艺人名称</span>
            <input
              value={query}
              onChange={handleQueryChange}
              onFocus={() => setIsSuggestionOpen(suggestions.length > 0)}
              placeholder="输入艺人名字，如：周杰伦"
            />
            {isSuggestionOpen && suggestions.length > 0 && (
              <div className="suggestion-list" role="listbox" aria-label="艺人搜索建议">
                {suggestions.map((item) => (
                  <button
                    className="suggestion-option"
                    key={item.id}
                    type="button"
                    aria-label={`选择 ${item.name}`}
                    onClick={() => handleSelectSuggestion(item)}
                  >
                    <span>
                      <strong>{item.name}</strong>
                      <small>{item.tags || '暂无标签'}</small>
                    </span>
                    <em>{item.profile?.public_ranking ? '有公开来源' : item.heat_score > 0 ? `热度 ${item.heat_score}` : ''}</em>
                  </button>
                ))}
              </div>
            )}
          </label>
          <button className="button button-primary" disabled={status === 'loading'} type="submit">
            {status === 'loading' ? '查询中...' : '查询热度'}
          </button>
        </form>
      </section>

      {status === 'error' && (
        <div className="state-panel error">
          <strong>艺人数据查询失败</strong>
          <span>请确认后端服务状态后重试。</span>
        </div>
      )}

      {status === 'empty' && (
        <div className="state-panel">
          <strong>未找到匹配艺人</strong>
          <span>请尝试输入更完整的艺人名称。</span>
        </div>
      )}

      {artist && <div className="page-stack">
        <section className="artist-overview">
          <article className="panel artist-profile">
            <div className="artist-identity">
              <div className="artist-avatar" aria-hidden="true">{artist.name?.[0]}</div>
              <div>
                <span className="status-badge warning">{ranked ? '榜单资料待核验' : '资料待核验'}</span>
                <h3>{artist.name}</h3>
                <p>{artist.tags || '暂无标签'}</p>
              </div>
            </div>
            <dl className="artist-facts">
              <div><dt>参考热度</dt><dd>{artist.heat_score > 0 ? artist.heat_score : '暂无记录'}</dd></div>
              <div><dt>粉丝规模参考</dt><dd>{artist.fan_count && !['0','待补充'].includes(artist.fan_count) ? artist.fan_count : '暂无记录'}</dd></div>
              <div><dt>历史风险参考</dt><dd className={artist.risk_level > 2 ? 'text-danger' : ''}>{artist.risk_level > 0 ? `${artist.risk_level} / 5` : '暂无记录'}</dd></div>
            </dl>
          </article>
        </section>
        <ArtistDimensions artist={artist} />
        <PublicArtistSources key={artist.id} profile={artist.profile} />
      </div>}

      {status === 'idle' && !artist && (
        <div className="state-panel">
          <strong>开始一次艺人分析</strong>
          <span>输入艺人名称后即可查看热度、粉丝量和风险信息。</span>
        </div>
      )}
    </div>
  )
}
