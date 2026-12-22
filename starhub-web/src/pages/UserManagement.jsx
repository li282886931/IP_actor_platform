import { useEffect, useState } from 'react'

import { createUser, deleteUser, listUsers, updateUser, searchArtist } from '../api'
import { loadErrorMessage } from '../utils/loadErrorMessage'

const USER_GROUPS = [
  { code: 'Investor', name: '资方', role: 'Investor', description: '项目评估、资金缺口与风险核验' },
  { code: 'Artist', name: '艺人', role: 'Artist', description: '个人资料、关联演出与专属宣发' },
  { code: 'B', name: '主办方', role: 'B', description: '项目创建、财务测算、决策推进与任务管理' },
  { code: 'Brand', name: '品牌方', role: 'Brand', description: '查看品牌合作、受众洞察与投放表现' },
  { code: 'G', name: '政府 / 文旅', role: 'G', description: '查看城市文旅、消费拉动与活动风险' },
  { code: 'C', name: '观众端', role: 'C', description: '浏览演出、查看推荐并管理预约' },
]

function canManageUsers(user) {
  return user?.can_manage_users || user?.group_code === 'root' || user?.account === 'root'
}

const PAGE_SIZE = 10

export default function UserManagement({ currentUser, creationOnly = false }) {
  const [users, setUsers] = useState([])
  const [page, setPage] = useState(1)
  const [changing, setChanging] = useState({})
  const [statusErrors, setStatusErrors] = useState({})
  const pages = Math.max(1, Math.ceil(users.length / PAGE_SIZE))
  const currentPage = Math.min(page, pages)
  const pageUsers = users.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const [artists, setArtists] = useState([])
  const [artistStatus, setArtistStatus] = useState('loading')
  const [artistAttempt, setArtistAttempt] = useState(0)
  const [selectedGroup, setSelectedGroup] = useState('B')
  const [status, setStatus] = useState('loading')
  const [listAttempt, setListAttempt] = useState(0)
  const [listError, setListError] = useState('')
  const [submitStatus, setSubmitStatus] = useState('idle')
  const [editingUserId, setEditingUserId] = useState(null)
  const [message, setMessage] = useState('')
  const [form, setForm] = useState({
    account: '',
    name: '',
    phone: '',
    password: '',
    group_code: 'B',
  })
  const [editForm, setEditForm] = useState({
    name: '',
    phone: '',
    password: '',
    group_code: 'B',
  })
  const authorized = canManageUsers(currentUser)
  const selectedGroupMeta = USER_GROUPS.find((group) => group.code === selectedGroup) || USER_GROUPS[0]

  useEffect(() => {
    if (!authorized) return
    let active = true
    setArtistStatus('loading')
    searchArtist('').then(response => {
      if (active) { setArtists(response.data.data || []); setArtistStatus('success') }
    }).catch(() => { if (active) setArtistStatus('error') })
    return () => { active = false }
  }, [authorized, artistAttempt])

  const artistSelector = (value, onChange, label) => <label className="field">
    <span>{label}</span><select value={value || ''} onChange={e => onChange(e.target.value)}>
      <option value="">暂不关联</option>
      {artists.map(artist => <option key={artist.id} value={artist.id}>{artist.name}（ID {artist.id}）</option>)}
    </select>
    {artistStatus === 'loading' && <small>正在加载艺人资料…</small>}
    {artistStatus === 'error' && <small>艺人资料加载失败 <button type="button" className="button button-secondary" onClick={() => setArtistAttempt(n => n + 1)}>重试加载</button></small>}
  </label>

  useEffect(() => {
    if (!authorized) {
      setStatus('forbidden')
      return
    }

    let active = true
    setStatus('loading')
    setListError('')
    listUsers(true)
      .then((response) => {
        if (!active) return
        if (!Array.isArray(response?.data?.data)) throw new Error('Invalid user list')
        setUsers(response.data.data)
        setStatus('success')
      })
      .catch((error) => {
        if (active) { setStatus('error'); setListError(loadErrorMessage(error, '用户列表')) }
      })

    return () => {
      active = false
    }
  }, [authorized, listAttempt])

  const handleGroupSelect = (groupCode) => {
    setSelectedGroup(groupCode)
    setForm((current) => ({ ...current, group_code: groupCode }))
  }

  const handleFieldChange = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
  }

  const handleEditFieldChange = (field, value) => {
    setEditForm((current) => ({ ...current, [field]: value }))
  }

  const handleCreateUser = async (event) => {
    event.preventDefault()
    if (!form.account.trim() || !form.password.trim()) {
      setMessage('请填写账号和密码')
      return
    }

    setSubmitStatus('loading')
    setMessage('')
    try {
      const response = await createUser({
        account: form.account.trim(),
        name: form.name.trim() || form.account.trim(),
        phone: form.phone.trim(),
        password: form.password,
        group_code: form.group_code,
        ...(form.group_code === 'Artist' ? { artist_id: form.artist_id ? Number(form.artist_id) : null } : {}),
      })
      setUsers((current) => [...current, response.data.data])
      setForm({ account: '', name: '', phone: '', password: '', group_code: response.data.data.group_code })
      setSubmitStatus('success')
      setMessage('用户已添加')
    } catch {
      setSubmitStatus('error')
      setMessage('用户添加失败')
    }
  }

  const handleDeleteUser = async (user) => {
    await deleteUser(user.id)
    setUsers((current) => current.filter((item) => item.id !== user.id))
  }

  const toggleStatus = async (user) => {
    if (changing[user.id]) return
    setChanging(previous => ({ ...previous, [user.id]: true }))
    setStatusErrors(previous => ({ ...previous, [user.id]: '' }))
    try {
      const status = user.status === 'active' ? 'disabled' : 'active'
      const response = await updateUser(user.id, { status })
      const saved = response.data.data
      if (saved?.id !== user.id || saved.status !== status) throw new Error('Invalid user status response')
      setUsers(previous => previous.map(item => item.id === user.id ? { ...item, status: saved.status } : item))
    } catch (error) {
      const message = error?.response?.status === 403 ? '当前账号没有修改状态的权限。' : '状态切换失败，请重试。'
      setStatusErrors(previous => ({ ...previous, [user.id]: message }))
    } finally {
      setChanging(previous => ({ ...previous, [user.id]: false }))
    }
  }

  const startEditUser = (user) => {
    setEditingUserId(user.id)
    setEditForm({
      name: user.name || '',
      phone: user.phone || '',
      password: '',
      group_code: user.group_code || selectedGroup,
      artist_id: user.artist_id || '',
    })
  }

  const cancelEditUser = () => {
    setEditingUserId(null)
    setEditForm({ name: '', phone: '', password: '', group_code: selectedGroup })
  }

  const handleUpdateUser = async (event, user) => {
    event.preventDefault()
    const payload = {
      name: editForm.name.trim() || user.account,
      phone: editForm.phone.trim(),
      group_code: editForm.group_code,
    }
    if (editForm.password.trim()) {
      payload.password = editForm.password
    }
    if (editForm.group_code === 'Artist') payload.artist_id = editForm.artist_id ? Number(editForm.artist_id) : null
    try {
      const response = await updateUser(user.id, payload)
      setUsers((current) => current.map((item) => (
        item.id === user.id ? response.data.data : item
      )))
      cancelEditUser()
    } catch {
      setSubmitStatus('error')
      setMessage('用户修改失败，请检查关联艺人后重试')
    }
  }

  if (!authorized) {
    return (
      <div className="state-panel error">
        <strong>无权访问用户管理</strong>
        <span>请使用 root 账号登录。</span>
      </div>
    )
  }

  return (
    <div className="page-stack">
      <section className="page-lead">
        <div>
          <span className="eyebrow">ACCESS CONTROL</span>
          <h2>{creationOnly ? '创建角色账号' : '用户管理'}</h2>
          <p>{creationOnly ? '选择业务角色并创建对应账号，登录后由该账号进入专属页面。' : '维护平台账号，并按固定业务用户组管理页面权限。'}</p>
        </div>
      </section>

      <section className="user-group-grid" aria-label="用户组说明">
        {USER_GROUPS.map((group) => (
          <div
            className="user-group-card"
            key={group.code}
          >
            <span>{group.code}</span>
            <strong>{group.name}</strong>
            <small>{group.description}</small>
          </div>
        ))}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">CREATE USER</span>
            <h3>添加{selectedGroupMeta.name}用户</h3>
          </div>
        </div>
        <form className="user-create-form" onSubmit={handleCreateUser}>
          <div className="form-grid">
            <label className="field">
              <span>用户账号</span>
              <input value={form.account} onChange={(event) => handleFieldChange('account', event.target.value)} />
            </label>
            <label className="field">
              <span>用户姓名</span>
              <input value={form.name} onChange={(event) => handleFieldChange('name', event.target.value)} />
            </label>
            <label className="field">
              <span>初始密码</span>
              <input type="password" value={form.password} onChange={(event) => handleFieldChange('password', event.target.value)} />
            </label>
            <label className="field">
              <span>手机号</span>
              <input value={form.phone} onChange={(event) => handleFieldChange('phone', event.target.value)} placeholder="用于小程序授权登录绑定" />
            </label>
            <div className="user-group-submit-row">
              <label className="field">
                <span>用户组</span>
                <select value={selectedGroup} onChange={event => handleGroupSelect(event.target.value)}>
                  {USER_GROUPS.map(group => <option key={group.code} value={group.code}>{group.name}</option>)}
                </select>
              </label>
              <button className="button button-primary" disabled={submitStatus === 'loading'} type="submit">
                {submitStatus === 'loading' ? '添加中...' : '添加用户'}
              </button>
            </div>
            {form.group_code === 'Artist' && artistSelector(form.artist_id, value => handleFieldChange('artist_id', value), '关联艺人')}
          </div>
        </form>
        {message && <div className={`inline-message ${submitStatus === 'success' ? 'success' : 'error'}`}>{message}</div>}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">USERS</span>
            <h3>全部用户</h3>
          </div>
          {status === 'success' && <span className="section-count">{users.length} 个用户</span>}
        </div>
        {status === 'loading' && <div className="state-panel">正在加载用户数据...</div>}
        {status === 'error' && <div className="state-panel error" role="alert">
          <span>{listError}</span>
          <button type="button" className="button button-secondary" onClick={() => setListAttempt(value => value + 1)}>重试加载用户</button>
        </div>}
        {status === 'success' && users.length === 0 && <div className="state-panel" role="status">暂无记录</div>}
        {status === 'success' && users.length > 0 && (
          <>
          <div className="users-scroll" tabIndex={0} role="region" aria-label="用户列表">
            <table className="users-table" aria-label="全部用户"><thead><tr>
              {['账号', '姓名', '用户组', '手机号', '关联艺人', '状态', ...(!creationOnly ? ['操作'] : [])].map(title => <th key={title} scope="col">{title}</th>)}
            </tr></thead><tbody>
            {pageUsers.map((user) => (
              <tr key={user.id}>
                {editingUserId === user.id ? (
                  <td colSpan={7}>
                  <form className="inline-edit-form" onSubmit={(event) => handleUpdateUser(event, user)}>
                    <strong>{user.account}</strong>
                    <label className="field">
                      <span>编辑用户姓名</span>
                      <input value={editForm.name} onChange={(event) => handleEditFieldChange('name', event.target.value)} />
                    </label>
                    <label className="field">
                      <span>新密码</span>
                      <input type="password" value={editForm.password} onChange={(event) => handleEditFieldChange('password', event.target.value)} />
                    </label>
                    <label className="field">
                      <span>编辑手机号</span>
                      <input value={editForm.phone} onChange={(event) => handleEditFieldChange('phone', event.target.value)} />
                    </label>
                    <label className="field">
                      <span>编辑用户组</span>
                      <select value={editForm.group_code} onChange={(event) => handleEditFieldChange('group_code', event.target.value)}>
                        {USER_GROUPS.map((group) => (
                          <option key={group.code} value={group.code}>{group.name}</option>
                        ))}
                      </select>
                    </label>
                    <div className="inline-actions">
                      <button className="button button-primary" type="submit">保存修改</button>
                      <button className="button button-secondary" type="button" onClick={cancelEditUser}>取消</button>
                    </div>
                    {editForm.group_code === 'Artist' && artistSelector(editForm.artist_id, value => handleEditFieldChange('artist_id', value), '编辑关联艺人')}
                  </form>
                  </td>
                ) : (
                  <>
                    <th scope="row">{user.account}</th><td>{user.name || '—'}</td>
                    <td>{user.group_code === 'root' ? '管理员' : USER_GROUPS.find(g => g.code === user.group_code)?.name || user.group_code || '—'}</td>
                    <td>{user.phone || '未绑定手机号'}</td>
                    <td>{user.group_code !== 'Artist' ? '—' : user.artist_id ? artists.find(a => a.id === user.artist_id)?.name || `ID ${user.artist_id}` : '艺人资料未关联'}</td>
                    <td><div className="account-status">
                      <span>{({active: '已启用', disabled: '已停用', inactive: '已停用'})[user.status] || user.status || '—'}</span>
                      {['active', 'disabled', 'inactive'].includes(user.status) && user.account !== 'root' && user.group_code !== 'root' && user.id !== currentUser.id && (
                        <button type="button" className="button button-secondary" disabled={changing[user.id]} onClick={() => toggleStatus(user)}
                          aria-label={`${user.status === 'active' ? '停用' : '启用'} ${user.account}`}>
                          {changing[user.id] ? '处理中…' : user.status === 'active' ? '停用' : '启用'}
                        </button>
                      )}
                    </div>{statusErrors[user.id] && <small role="alert">{statusErrors[user.id]}</small>}</td>
                    {!creationOnly && <td className="users-actions"><div className="inline-actions user-row-actions">
                      <button className="button button-secondary" type="button" onClick={() => startEditUser(user)}>
                        修改
                      </button>
                      <button className="button button-secondary" type="button" onClick={() => handleDeleteUser(user)}>
                        删除
                      </button>
                    </div></td>}
                  </>
                )}
              </tr>
            ))}
            </tbody></table>
          </div>
          <nav className="users-pagination" aria-label="用户列表分页">
            <span aria-live="polite">第 {currentPage} / {pages} 页</span>
            <button type="button" className="button button-secondary" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>上一页</button>
            <button type="button" className="button button-secondary" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>下一页</button>
          </nav>
          </>
        )}
      </section>
    </div>
  )
}
