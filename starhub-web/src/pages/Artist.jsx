import { useState } from 'react'

import { searchArtist } from '../api'

const rankingNames = { solo: '个人艺人', band: '乐队', group: '音乐组合' }

function sourceLink(value) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null
  } catch { return null }
}

function PublicArtistSources({ profile }) {
  const ranking = profile?.public_ranking
  const references = profile?.public_references || []
  const update = profile?.public_collection
  if (!ranking && !references.length && !update) return null
  const rankingUrl = sourceLink(ranking?.source_url)
  return <article className="panel">
    <h3>公开榜单与资料</h3>
    {ranking && <p>{rankingNames[ranking.kind]} · 第 {ranking.rank} 名 · 榜单日期 {ranking.as_of} · 待核验
      {rankingUrl && <> · <a href={rankingUrl} target="_blank" rel="noreferrer">原始榜单</a></>}
    </p>}
    {ranking?.methodology && <p>{ranking.methodology}</p>}
    {update && <p>最近检索：{update.checked_on} · 本次匹配 {update.matched_sources} 个来源</p>}
    {references.length ? <details>
      <summary>查看 {references.length} 条公开资料</summary>
      <ul>{references.map(item => {
        const url = sourceLink(item.source_url)
        return <li key={item.source_url}>
          {url ? <a href={url} target="_blank" rel="noreferrer">{item.title || '查看原始来源'}</a> : item.title}
          {' · 待核验'}{item.published_at && ` · 发布：${item.published_at}`}
          {item.summary && <p>{item.summary}</p>}
        </li>
      })}</ul>
    </details> : <p>暂无记录</p>}
  </article>
}

export default function Artist({ role = 'B' }) {
  const [query, setQuery] = useState('')
  const [artist, setArtist] = useState(null)
  const [status, setStatus] = useState('idle')
  const [suggestions, setSuggestions] = useState([])
  const [isSuggestionOpen, setIsSuggestionOpen] = useState(false)
  const ranked = Boolean(artist?.profile?.public_ranking)

  const handleQueryChange = async (event) => {
    const value = event.target.value
    const keyword = value.trim()
    setQuery(value)

    if (!keyword) {
      setSuggestions([])
      setIsSuggestionOpen(false)
      setArtist(null)
      setStatus('idle')
      return
    }

    try {
      const response = await searchArtist(keyword)
      setSuggestions(response.data.data || [])
      setIsSuggestionOpen(true)
    } catch {
      setSuggestions([])
      setIsSuggestionOpen(false)
    }
  }

  const handleSearch = async (event) => {
    event?.preventDefault()
    if (!query.trim()) return

    setStatus('loading')
    try {
      const response = await searchArtist(query.trim())
      const result = response.data.data?.[0] || null
      setArtist(result)
      setStatus(result ? 'success' : 'empty')
    } catch {
      setArtist(null)
      setStatus('error')
    }
  }

  const handleSelectSuggestion = (selectedArtist) => {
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
          <h2>{role === 'C' ? '查找你关注的艺人' : '艺人热度与风险洞察'}</h2>
          <p>通过公开热度、粉丝规模和风险等级辅助演出与合作决策。</p>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">QUICK SEARCH</span>
            <h3>艺人查询</h3>
          </div>
          <span className="panel-note">支持艺人名称模糊搜索</span>
        </div>
        <form className="search-form" onSubmit={handleSearch}>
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
                    <em>{item.profile?.public_ranking ? `榜单第 ${item.profile.public_ranking.rank} 名` : `热度 ${item.heat_score}`}</em>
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

      {artist && (
        <section className="artist-overview">
          <article className="panel artist-profile">
            <div className="artist-identity">
              <div className="artist-avatar" aria-hidden="true">{artist.name?.[0]}</div>
              <div>
                <span className="status-badge positive">{ranked ? '榜单资料待核验' : '数据已更新'}</span>
                <h3>{artist.name}</h3>
                <p>{artist.tags || '暂无标签'}</p>
              </div>
            </div>
            <dl className="artist-facts">
              <div><dt>综合热度</dt><dd>{ranked && !artist.heat_score ? '暂无记录' : artist.heat_score}</dd></div>
              <div><dt>全网粉丝</dt><dd>{ranked && (!artist.fan_count || artist.fan_count === '0') ? '暂无记录' : artist.fan_count}</dd></div>
              <div><dt>风险等级</dt><dd className={artist.risk_level > 2 ? 'text-danger' : ''}>{ranked && !artist.risk_level ? '暂无记录' : `${artist.risk_level} / 5`}</dd></div>
            </dl>
          </article>

          <PublicArtistSources profile={artist.profile} />
          {!ranked && <article className="panel insight-panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">AI INSIGHT</span>
                <h3>演出建议</h3>
              </div>
            </div>
            <p>该艺人当前关注度较高，建议优先评估一线及新一线城市的大型场馆档期。</p>
            <div className="recommendation-list">
              <span>推荐档期<strong>暑期 / 国庆</strong></span>
              <span>建议场馆<strong>大型体育场</strong></span>
              <span>传播重点<strong>经典作品与现场感</strong></span>
            </div>
          </article>}
        </section>
      )}

      {status === 'idle' && (
        <div className="state-panel">
          <strong>开始一次艺人分析</strong>
          <span>输入艺人名称后即可查看热度、粉丝量和风险信息。</span>
        </div>
      )}
    </div>
  )
}
