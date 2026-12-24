import { useEffect, useState } from 'react'
import { getProjectWeatherForecast } from '../decisionApi'
import { loadErrorMessage } from '../utils/loadErrorMessage'

const unavailable = {
  needs_city: '暂无记录。补齐项目城市后可查看预报。',
  not_configured: '暂无该项目可用的和风天气接入。',
  city_unresolved: '暂无记录。未能唯一匹配项目城市，请核对城市名称。',
  no_forecast: '暂无当前城市的有效预报。',
}

const weekdays = ['一', '二', '三', '四', '五', '六', '日']
const eventTypes = [
  ['date', '演出日', 'show'],
  ['application_due', '报批截止', 'application'],
  ['permit_due', '批文最晚', 'permit'],
]
const chinaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', dateStyle: 'short' })
const shiftMonth = (month, offset) => {
  const [year, index] = month.split('-').map(Number)
  return new Date(Date.UTC(year, index - 1 + offset, 1)).toISOString().slice(0, 7)
}

function monthWeeks(month) {
  const [year, index] = month.split('-').map(Number)
  const start = (new Date(Date.UTC(year, index - 1, 1)).getUTCDay() + 6) % 7
  const length = new Date(Date.UTC(year, index, 0)).getUTCDate()
  return Array.from({ length: Math.ceil((start + length) / 7) }, (_, week) =>
    weekdays.map((_, i) => {
      const day = week * 7 + i - start + 1
      return day < 1 || day > length ? null : `${month}-${String(day).padStart(2, '0')}`
    }))
}

export default function ProjectCalendar({ projectId, schedule }) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const today = chinaDate.format(new Date())
  const todayMonth = today.slice(0, 7)
  const [month, setMonth] = useState(todayMonth)
  const [selectedDay, setSelectedDay] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    getProjectWeatherForecast(projectId, controller.signal).then(({ data: { data } }) => {
      if (data.project_id !== projectId || !Array.isArray(data.daily)) throw new Error('Invalid weather response')
      if (!controller.signal.aborted) setState({ status: 'ready', data })
    }).catch(error => {
      if (!controller.signal.aborted) setState({ status: 'error', message: loadErrorMessage(error, '天气预报') })
    })
    return () => controller.abort()
  }, [projectId, attempt])
  const data = state.data
  const daily = data?.status === 'ready' ? data.daily : []
  const weather = new Map(daily.map(day => [day.date, day]))
  const events = new Map()
  if (schedule) for (const [field, label, kind] of eventTypes) {
    const day = schedule[field]
    if (day) events.set(day, [...(events.get(day) || []), { label, kind }])
  }
  const activeDay = selectedDay.startsWith(month) ? selectedDay
    : weather.has(today) && today.startsWith(month) ? today
      : daily.find(day => day.date.startsWith(month))?.date
  const selectedWeather = weather.get(activeDay)
  const selectedEvents = events.get(activeDay) || []
  const hasEntries = [...weather.keys(), ...events.keys()].some(day => day.startsWith(month))
  const showMonth = schedule?.date?.slice(0, 7)
  const [year, monthNumber] = month.split('-').map(Number)

  return <section className="panel">
    <div className="decision-month-heading">
      <div><h3>项目日历与批文倒排</h3>
        {!schedule && <p className="role-muted">当前项目档期待确认，暂不生成报批倒排。</p>}
        {schedule && <p className="role-muted">登记演出日期：<time dateTime={schedule.date}>{schedule.date}</time></p>}
        {data?.status === 'ready' && <p className="role-muted">{data.location} · 和风天气近期预报</p>}
      </div>
      <nav aria-label="切换月份" className="decision-month-nav">
        <button type="button" className="button button-secondary" onClick={() => setMonth(shiftMonth(month, -1))}>上个月</button>
        <button type="button" className="button button-secondary" onClick={() => setMonth(todayMonth)} disabled={month === todayMonth}>本月</button>
        <button type="button" className="button button-secondary" onClick={() => setMonth(shiftMonth(month, 1))}>下个月</button>
        {showMonth && showMonth !== month && <button type="button" className="button button-secondary" onClick={() => {
          setMonth(showMonth); setSelectedDay(schedule.date)
        }}>跳到演出月</button>}
      </nav>
    </div>
    <div className="users-scroll" tabIndex={0} role="region" aria-label="月历，可横向滚动">
      <table className="decision-month" aria-label="项目月历">
        <caption aria-live="polite">{year} 年 {monthNumber} 月</caption>
        <thead><tr>{weekdays.map(day => <th key={day} scope="col">周{day}</th>)}</tr></thead>
        <tbody>{monthWeeks(month).map((week, index) => <tr key={index}>{week.map((day, i) => {
          if (!day) return <td key={i} className="decision-month-blank" />
          const forecast = weather.get(day)
          const entries = events.get(day) || []
          const number = Number(day.slice(8))
          return <td key={day} className={day === activeDay ? 'decision-month-selected' : undefined}>
            {forecast || entries.length > 0
              ? <button type="button" className="decision-month-day" aria-label={`查看 ${day} 详情`}
                aria-current={day === today ? 'date' : undefined} aria-pressed={day === activeDay} onClick={() => setSelectedDay(day)}>{number}</button>
              : <time dateTime={day} className="decision-month-day" aria-current={day === today ? 'date' : undefined}>{number}</time>}
            {entries.map(entry => <span key={entry.kind} className={`decision-month-event event-${entry.kind}`}>{entry.label}</span>)}
            {forecast && <span className="decision-month-forecast">{forecast.text_day || '白天天气未提供'} · {forecast.temp_min}–{forecast.temp_max} ℃</span>}
          </td>
        })}</tr>)}</tbody>
      </table>
    </div>
    {!hasEntries && state.status === 'ready' && <p className="role-muted">本月暂无已登记节点或可用预报。</p>}
    {(selectedWeather || selectedEvents.length > 0) && <div className="decision-month-detail" aria-live="polite">
      <strong>{activeDay} · 日期详情</strong>
      {selectedEvents.length > 0 && <p>{selectedEvents.map(entry => entry.label).join('、')}</p>}
      {selectedWeather && <p>白天 {selectedWeather.text_day || '—'} · 夜间 {selectedWeather.text_night || '—'} · {selectedWeather.temp_min} ℃ / {selectedWeather.temp_max} ℃
        {selectedWeather.wind_scale_day && ` · 白天风力 ${selectedWeather.wind_scale_day} 级`}
        {selectedWeather.humidity != null && ` · 湿度 ${selectedWeather.humidity}%`}</p>}
    </div>}
    {state.status === 'loading' && <p className="role-muted" role="status">正在加载天气预报…</p>}
    {state.status === 'error' && <p className="inline-message error" role="alert">{state.message}{' '}
      <button type="button" className="button button-secondary" onClick={() => {
        setState({ status: 'loading' }); setAttempt(n => n + 1)
      }}>重试天气</button></p>}
    {data && data.status !== 'ready' && <p className="role-muted">{unavailable[data.status] || '暂无记录'}</p>}
    {data?.status === 'ready' && <>
      <p className="role-muted">来源：{data.source_url ? <a href={data.source_url} target="_blank" rel="noreferrer">和风天气</a> : '和风天气'}
        {data.updated_at && <> · 更新于 <time dateTime={data.updated_at}>{data.updated_at.replace('T', ' ')}</time></>}</p>
      <p className="role-muted">{!data.schedule_date ? '演出日期待确认，以上仅为城市近期预报。'
        : !data.event_day_available ? '演出日不在当前预报窗口内，以上不代表演出当日天气。'
        : '以上为演出城市预报，现场安排请结合临近更新和场馆情况核对。'}</p>
    </>}
  </section>
}
