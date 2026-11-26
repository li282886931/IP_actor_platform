import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { getAudienceDemand, submitAudienceDemand } from '../api'

const monthNow = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit',
}).format(new Date())
const number = value => Number(value || 0).toLocaleString('zh-CN')
const formatTime = value => value ? new Date(value).toLocaleString('zh-CN', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
}) : '—'

export default function AudienceDemand() {
  const cityListId = useId()
  const [draftCity, setDraftCity] = useState('')
  const [scope, setScope] = useState({ city: '', month: monthNow(), limit: 50 })
  const [snapshot, setSnapshot] = useState(null)
  const [loading, setLoading] = useState(true)
  const [readError, setReadError] = useState('')
  const [writeError, setWriteError] = useState('')
  const [notice, setNotice] = useState('')
  const [artistId, setArtistId] = useState('')
  const [pending, setPending] = useState(null)
  const sequence = useRef(0)
  const currentScope = useRef(scope)
  currentScope.current = scope
  const mutationLock = useRef(false)
  const alive = useRef(true)

  const refresh = useCallback(async () => {
    const request = ++sequence.current
    setLoading(true)
    try {
      const response = await getAudienceDemand(scope)
      if (!alive.current || request !== sequence.current) return
      const data = response.data?.data
      if (!data || !Array.isArray(data.ranking) || !Array.isArray(data.artists)) {
        throw new Error('invalid board response')
      }
      setSnapshot({ scope, data })
      setReadError('')
    } catch {
      if (alive.current && request === sequence.current) {
        setReadError('榜单暂时无法更新，请重试。')
      }
    } finally {
      if (alive.current && request === sequence.current) setLoading(false)
    }
  }, [scope])

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; sequence.current += 1 }
  }, [])
  useEffect(() => {
    setNotice('')
    setWriteError('')
    refresh()
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden' && !mutationLock.current) refresh()
    }, 30000)
    return () => { window.clearInterval(timer); sequence.current += 1 }
  }, [refresh])

  const matchesScope = snapshot?.scope === scope
  const data = matchesScope ? snapshot.data : null
  const artists = snapshot?.data.artists || []
  const cities = snapshot?.data.cities || []
  const ranking = data?.ranking || []
  const pastMonth = scope.month < monthNow()
  const canWant = !!scope.city && !!data && !pastMonth && !pending

  const applyCity = event => {
    event.preventDefault()
    const city = draftCity.trim()
    if (!city) { setWriteError('请填写想看城市。'); return }
    setDraftCity(city)
    setScope(previous => ({ ...previous, city }))
  }
  const act = async (id, action) => {
    if (mutationLock.current || !scope.city || !id || !data) return
    mutationLock.current = true
    setPending(id)
    setWriteError('')
    setNotice('')
    const submittedScope = scope
    try {
      await submitAudienceDemand({
        artist_id: Number(id), city: scope.city, month: scope.month, action,
        request_key: crypto.randomUUID(),
      })
      if (!alive.current || submittedScope !== currentScope.current) return
      setNotice(action === 'want' ? '已登记想看意向。' : '已取消想看意向。')
      await refresh()
    } catch (error) {
      if (alive.current && submittedScope === currentScope.current) {
        const detail = error?.response?.data?.detail
        setWriteError(typeof detail === 'string' ? detail : '想看意向未提交成功，请重试。')
      }
    } finally {
      mutationLock.current = false
      if (alive.current) setPending(null)
    }
  }

  return <section className="panel audience-demand" aria-labelledby={`${cityListId}-heading`}>
    <div className="panel-heading">
      <div><h3 id={`${cityListId}-heading`}>地区观众呼声榜</h3>
        <p className="role-muted">希望谁来你的城市？选择月份，让每一份观演意向被看见。</p></div>
      <button className="button button-secondary" type="button" onClick={refresh} disabled={loading || !!pending}>
        {loading ? '更新中…' : '刷新榜单'}
      </button>
    </div>
    <form className="demand-filters" onSubmit={applyCity}>
      <label className="field"><span>想看城市</span><input list={cityListId} value={draftCity}
        onChange={event => setDraftCity(event.target.value)} placeholder="输入城市，如成都" maxLength={128} /></label>
      <datalist id={cityListId}>{cities.map(city => <option key={city} value={city} />)}</datalist>
      <label className="field"><span>观演月份</span><input type="month" value={scope.month}
        onChange={event => {
          if (/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(event.target.value)) {
            setScope(previous => ({ ...previous, month: event.target.value }))
          }
        }} /></label>
      <label className="field"><span>榜单范围</span><select aria-label="榜单范围" value={scope.limit}
        onChange={event => setScope(previous => ({ ...previous, limit: Number(event.target.value) }))}>
        <option value={50}>Top 50</option><option value={100}>Top 100</option>
      </select></label>
      <button className="button button-secondary" type="submit">查看榜单</button>
    </form>

    {readError && <p className="inline-message error" role="alert">{readError}</p>}
    <div className="demand-summary">
      <strong>{scope.city || '待选择城市'} · {scope.month.replace('-', ' 年 ')} 月</strong>
      <span>{data ? `${number(data.total_intents)} 份有效意向 · ${number(data.total_artists)} 位艺人` : '等待统计'}</span>
    </div>
    {loading && !data ? <div className="state-panel" role="status">正在读取观众意向…</div>
      : !scope.city ? <div className="state-panel">请选择想看城市，查看当地观演意向。</div>
      : !data ? <div className="state-panel">暂时无法读取该城市、月份的意向，请刷新榜单。</div>
      : !ranking.length ? <div className="state-panel">该城市、月份暂无有效想看意向。</div>
      : <div className="demand-table-wrap">
        <table className="demand-table">
          <caption className="sr-only">{scope.city} {scope.month} 观众呼声榜</caption>
          <thead><tr><th scope="col">排名</th><th scope="col">艺人</th><th scope="col">想看人数</th>
            <th scope="col">近 7 天新增</th><th scope="col">我的意向</th></tr></thead>
          <tbody>{ranking.map(row => <tr key={row.artist_id}>
            <td className={row.rank <= 3 ? 'demand-rank demand-rank-top' : 'demand-rank'}>{String(row.rank).padStart(2, '0')}</td>
            <th scope="row"><strong>{row.artist_name}</strong>{row.tags && <small>{row.tags}</small>}</th>
            <td>{number(row.want_count)} 人</td><td className="demand-growth">+{number(row.new_7d)} 人</td>
            <td><button className={`button ${row.wanted ? 'button-secondary' : 'button-primary'}`}
              type="button" disabled={!!pending || !data || (!row.wanted && pastMonth)}
              aria-label={`${row.wanted ? '取消想看' : '我也想看'} · ${row.artist_name}`}
              onClick={() => act(row.artist_id, row.wanted ? 'cancel' : 'want')}>
              {pending === row.artist_id ? '提交中…' : row.wanted ? '取消想看' : '我也想看'}
            </button></td>
          </tr>)}</tbody>
        </table>
      </div>}

    <form className="demand-register" onSubmit={event => {
      event.preventDefault()
      if (canWant) act(artistId, 'want')
    }}>
      <label className="field"><span>想看艺人</span><select aria-label="想看艺人" value={artistId} onChange={event => setArtistId(event.target.value)}>
        <option value="">选择想看的艺人</option>
        {artists.map(artist => <option key={artist.id} value={artist.id}>{artist.name}</option>)}
      </select></label>
      <button className="button button-primary" type="submit" disabled={!canWant || !artistId}>希望来我的城市</button>
      <p className="role-muted">{pastMonth ? '历史月份仅支持查看和取消，请选择本月或未来月份登记。'
        : '每位艺人在同一城市、月份，每个账号只计一份意向。'}</p>
    </form>
    {writeError && <p className="inline-message error" role="alert">{writeError}</p>}
    {notice && <p className="demand-notice" role="status">{notice}</p>}
    <details className="demand-method"><summary>数据来源与统计口径</summary>
      <p>来源：{data?.source || '本站观众意向'}。仅反映当前空间有效观众账号主动登记的观演意向，不代表全城观众、购票人数或演出官宣。</p>
      <p>近 7 天新增统计首次登记在近 7 天内且当前仍有效的意向；取消后恢复不重复计入新增。未来月份表示当前收集的意向，不是热度预测。</p>
      <p>抖音、微博、大麦等外部数据尚未接入本榜。榜单每 30 秒自动更新，也可手动刷新。</p>
    </details>
    <p className="demand-updated">统计时间：{formatTime(data?.updated_at)} · 不足 {scope.limit} 位时按实际数量展示</p>
  </section>
}
