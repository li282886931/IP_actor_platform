import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { updateUser } from '../api'
import './UserEditDialog.css'

export default function UserEditDialog({ user, currentUser, groups, artists, artistStatus, onRetryArtists, onCancel, onSaved }) {
  const dialog = useRef(null)
  const saving = useRef(false)
  const [form, setForm] = useState({ group: user.group_code || '', name: user.name || '', phone: user.phone || '', password: '', confirmation: '', artist: String(user.artist_id || '') })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const protectedGroup = user.group_code === 'root' || user.account === 'root' || user.id === currentUser?.id
  const change = (key, value) => { setForm(previous => ({ ...previous, [key]: value })); setError('') }
  useEffect(() => {
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (typeof dialog.current.showModal === 'function') dialog.current.showModal()
    else dialog.current.setAttribute('open', '')
    dialog.current.querySelector('input:not(:disabled), select:not(:disabled)')?.focus()
    return () => { document.body.style.overflow = previousOverflow; previousFocus?.focus?.() }
  }, [])
  function close() { if (!saving.current) onCancel() }
  function keyboard(event) {
    if (event.key === 'Escape') { event.preventDefault(); close() }
    if (event.key !== 'Tab') return
    const nodes = [...dialog.current.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')]
    const first = nodes[0], last = nodes[nodes.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }
  async function save(event) {
    event.preventDefault()
    if (saving.current) return
    const payload = {}
    if (form.name.trim() !== (user.name || '')) {
      if (!form.name.trim()) { setError('用户名不能为空。'); return }
      payload.name = form.name.trim()
    }
    if (form.phone.trim() !== (user.phone || '')) {
      if (form.phone.trim() && !/^1\d{10}$/.test(form.phone.trim())) { setError('请输入有效的 11 位手机号。'); return }
      payload.phone = form.phone.trim()
    }
    if (!protectedGroup && form.group !== (user.group_code || '')) {
      if (!groups.some(item => item.code === form.group)) { setError('请选择用户组。'); return }
      payload.group_code = form.group
      if (form.group !== 'Artist') payload.artist_id = null
    }
    if (!protectedGroup && form.group === 'Artist' && (payload.group_code || Number(form.artist) !== (user.artist_id || 0))) {
      if (form.artist && !artists.some(item => item.id === Number(form.artist))) { setError('请选择真实艺人资料后保存。'); return }
      payload.artist_id = form.artist ? Number(form.artist) : null
    }
    if (form.password || form.confirmation) {
      if (!form.password.trim() || [...form.password].length < 8 || [...form.password].length > 128) { setError('新密码须为 8–128 个字符，且不能全为空白。'); return }
      if (form.password !== form.confirmation) { setError('两次输入的密码不一致。'); return }
      payload.password = form.password
    }
    if (!Object.keys(payload).length) { setError('请先修改需要更新的内容。'); return }
    saving.current = true; setBusy(true); setError('')
    try {
      const response = await updateUser(user.id, payload)
      const saved = response?.data?.code === 0 ? response.data.data : null
      if (saved?.id !== user.id || Object.entries(payload).some(([key, value]) => key !== 'password' && saved[key] !== value)) throw new Error('Invalid user update response')
      onSaved(saved)
    } catch (error) {
      setError(error?.response?.status === 401 ? '登录已失效，请重新登录。' : error?.response?.status === 403 ? '缺少修改用户的权限。' : '用户修改失败，请重试。')
    } finally { saving.current = false; setBusy(false) }
  }
  return createPortal(<dialog ref={dialog} className="user-edit-dialog" aria-labelledby="user-edit-title" aria-modal="true"
    onCancel={event => { event.preventDefault(); close() }} onKeyDown={keyboard} onClick={event => { if (event.target === event.currentTarget) close() }}>
    <form onSubmit={save}>
      <header className="user-edit-header"><div><h2 id="user-edit-title">修改用户</h2><p>{user.account}</p></div><button type="button" className="user-edit-close" aria-label="关闭修改用户" disabled={busy} onClick={close}>×</button></header>
      <p className="user-edit-hint">修改需要更新的内容后提交，密码留空则保留原密码。</p>
      <div className="user-edit-fields">
        <label className="field"><span>用户组</span><select aria-label="用户组" value={form.group} disabled={busy || protectedGroup} onChange={event => change('group', event.target.value)}>
          {protectedGroup && <option value={user.group_code}>管理员</option>}<option value="">请选择</option>{groups.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
        </select>{protectedGroup && <small>管理员用户组受保护。</small>}</label>
        <label className="field"><span>用户名</span><input value={form.name} disabled={busy} autoComplete="off" onChange={event => change('name', event.target.value)} /></label>
        <label className="field"><span>手机号</span><input value={form.phone} disabled={busy} type="tel" inputMode="tel" autoComplete="off" placeholder="11 位手机号" onChange={event => change('phone', event.target.value)} /></label>
        {form.group === 'Artist' && !protectedGroup && <label className="field"><span>关联艺人资料</span><select value={form.artist} disabled={busy || artistStatus !== 'success'} onChange={event => change('artist', event.target.value)}>
          <option value="">暂不关联（可选）</option>{artists.map(item => <option key={item.id} value={item.id}>{item.name}（ID {item.id}）</option>)}
        </select>{artistStatus === 'loading' && <small>正在加载艺人资料…</small>}{artistStatus === 'error' && <small>艺人资料加载失败 <button type="button" disabled={busy} onClick={onRetryArtists}>重试加载</button></small>}</label>}
        <label className="field"><span>新密码</span><input type="password" value={form.password} disabled={busy} autoComplete="new-password" placeholder="留空保留原密码" onChange={event => change('password', event.target.value)} /></label>
        {form.password && <label className="field"><span>确认新密码</span><input type="password" value={form.confirmation} disabled={busy} autoComplete="new-password" onChange={event => change('confirmation', event.target.value)} /></label>}
      </div>
      <small className="user-edit-hint">用户组决定对应工作台，项目职责需单独授权。</small>
      {error && <p className="user-edit-error" role="alert">{error}</p>}
      <footer className="user-edit-actions"><button className="button button-secondary" type="button" disabled={busy} onClick={close}>取消</button><button className="button button-primary" type="submit" disabled={busy}>{busy ? '提交中…' : '提交修改'}</button></footer>
    </form>
  </dialog>, document.body)
}
