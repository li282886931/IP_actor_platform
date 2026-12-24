import { useState } from 'react'
import { Link } from 'react-router-dom'
import { focusFields, preferenceRole, splitList, useCollaboration } from './collaborationSupport'

const options = {
  goals: { label: '合作目标', choices: [['曝光', '曝光'], ['互动', '互动'], ['转化', '转化']] },
  risk_levels: { label: '关注风险级别', choices: [['low', '低风险'], ['medium', '中风险'], ['high', '高风险']] },
}
const preferenceTitles = {
  Organizer: '项目与协作偏好',
  Brand: '品牌合作偏好',
  Government: '城市与风险偏好',
  Investor: '项目评估偏好',
}

function FocusPanel({ role, controller }) {
  const { data, mutate, busy } = controller
  const fields = focusFields[role]
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(key => [
    key, key === 'cities' ? (data.focus?.cities || []).join('，') : data.focus?.[key] || [],
  ])))
  const [feedback, setFeedback] = useState('')
  const update = (key, value) => { setValues(old => ({ ...old, [key]: value })); setFeedback('') }

  async function save(reset = false) {
    setFeedback('')
    const row = data.personal.find(r => r.type === 'focus')
    const existing = row?.payload || data.focus || {}
    const hidden = Object.fromEntries(Object.entries(existing).filter(([key]) => !fields.includes(key)))
    const visible = reset ? {} : Object.fromEntries(fields.map(key => [key, key === 'cities' ? splitList(values[key].replaceAll('、', '，')) : values[key]]))
    const changes = reset && !Object.keys(hidden).length ? { remove: true } : { payload: { ...hidden, ...visible } }
    if (await mutate('personal', { type: 'focus', record_key: 'default', ...changes, ...(row ? { revision: row.revision } : {}) })) {
      if (reset) setValues(Object.fromEntries(fields.map(key => [key, key === 'cities' ? '' : []])))
      setFeedback(reset ? '已恢复当前角色的默认关注设置' : '关注设置已保存')
    }
  }

  return <section className="panel">
    <h3>{preferenceTitles[role]}</h3>
    <form onSubmit={e => { e.preventDefault(); save() }}>
      <div>
        {fields.map(key => key === 'cities'
          ? <div key={key} className="collab-form-grid"><label><span>关注城市</span>
            <input disabled={busy} value={values.cities} onChange={e => update(key, e.target.value)} placeholder="例如：北京、上海" />
          </label></div>
          : <fieldset key={key} className="collab-checks" disabled={busy}><legend>{options[key].label}</legend>
            {options[key].choices.map(([value, label]) => <label key={value}>
              <input type="checkbox" checked={values[key].includes(value)}
                onChange={e => update(key, e.target.checked ? [...values[key], value] : values[key].filter(v => v !== value))} />{label}
            </label>)}
          </fieldset>)}
        <div className="collab-actions">
          <button type="button" className="button button-secondary" disabled={busy} onClick={() => save(true)}>恢复默认关注</button>
          <button className="button button-primary" disabled={busy}>保存关注设置</button>
        </div>
      </div>
      {feedback && <p role="status">{feedback}</p>}
    </form>
  </section>
}

function AvailabilityPanel({ controller, userId }) {
  const { data, mutate, busy, setError } = controller
  const [start, setStart] = useState(''), [end, setEnd] = useState(''), [note, setNote] = useState('')
  const [feedback, setFeedback] = useState('')
  const artist = data.members?.find(member => member.id === userId)
  const entries = data.personal.filter(r => r.type === 'availability')

  async function save(e) {
    e.preventDefault()
    setFeedback('')
    const from = new Date(start), until = new Date(end)
    if (!Number.isFinite(+from) || !Number.isFinite(+until) || until <= from) {
      setError('请填写有效时段，结束时间须晚于开始时间。')
      return
    }
    if (await mutate('personal', { type: 'availability', record_key: crypto.randomUUID(), payload: { start: from.toISOString(), end: until.toISOString(), note } })) {
      setStart(''); setEnd(''); setNote(''); setFeedback('档期已登记')
    }
  }
  async function remove(row) {
    setFeedback('')
    if (await mutate('personal', { type: 'availability', record_key: row.record_key, revision: row.revision, remove: true })) setFeedback('档期已删除')
  }

  return <section className="panel">
    <h3>个人档期登记</h3>
    <p className="role-muted">登记不可用时段，用于邀请冲突提示。具体时段和备注仅本人可见。</p>
    {artist && !artist.artist_id
      ? <p>关联艺人资料后即可登记档期。<Link to="/performer/profile">前往我的资料</Link></p>
      : <form onSubmit={save}>
        <div className="collab-form-grid">
          <label><span>档期开始时间</span><input type="datetime-local" required disabled={busy} value={start} onChange={e => setStart(e.target.value)} /></label>
          <label><span>档期结束时间</span><input type="datetime-local" required disabled={busy} value={end} onChange={e => setEnd(e.target.value)} /></label>
          <label><span>档期个人备注（选填）</span><input maxLength={1000} disabled={busy} value={note} onChange={e => setNote(e.target.value)} /></label>
        </div>
        <div className="collab-actions"><button className="button button-primary" disabled={busy}>登记档期</button></div>
      </form>}
    {entries.map(r => <div className="workspace-compact-row" key={r.id}>
      <div><strong>{new Date(r.payload.start).toLocaleString('zh-CN')} — {new Date(r.payload.end).toLocaleString('zh-CN')}</strong><small>{r.payload.note}</small></div>
      <button className="button button-secondary" disabled={busy || (artist && !artist.artist_id)} onClick={() => remove(r)}>删除档期</button>
    </div>)}
    {!entries.length && <p className="role-muted">暂无记录</p>}
    {feedback && <p role="status">{feedback}</p>}
  </section>
}

function PreferenceSettings({ role, userId }) {
  const controller = useCollaboration()
  const { data, error, reload } = controller
  return <>
    {error && <p className="state-panel error" role="alert">{String(error)} <button type="button" onClick={() => reload()}>重试</button></p>}
    {!data && !error && <p role="status">正在加载个人设置…</p>}
    {data && (role === 'Artist'
      ? <AvailabilityPanel controller={controller} userId={userId} />
      : <FocusPanel role={role} controller={controller} />)}
  </>
}

export default function PersonalPreferences({ role: userRole, userId }) {
  const role = preferenceRole(userRole)
  return <div className="role-workspace collaboration-workspace">
    <div className="page-lead">
      <div><h1>个人关注设置</h1>
        <p>{role === 'Artist' ? '管理本人在当前空间的不可用时段。'
          : role === 'Audience' ? '在收藏与预约中管理关注的艺人、城市和演出。'
          : '偏好仅用于当前账号和空间的协作排序。'}</p>
      </div>
      <Link className="button button-secondary" to="/collaboration">{role === 'Audience' ? '前往收藏与预约' : '返回协作事项'}</Link>
    </div>
    {(role === 'Artist' || focusFields[role]) && <PreferenceSettings key={role} role={role} userId={userId} />}
  </div>
}
