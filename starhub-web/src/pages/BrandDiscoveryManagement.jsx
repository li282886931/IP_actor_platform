import { useRef, useState } from 'react'
import { collaborationClient, collaborationMutation } from '../collaborationApi'
import { apiErrorMessage } from '../httpClient'
import { brandInterestStates, rightsTypes } from '../../../ip_actor_uniapp_x/services/brand'
import { useWorkspace, WorkspaceState } from './workspaceSupport'

const load = () => collaborationClient.get('/collaboration/brand-discovery')

export default function BrandDiscoveryManagement() {
  const [open, setOpen] = useState(false)
  return <section className="panel">
    <div className="panel-heading"><h3>品牌候选与合作意向</h3>
      <button type="button" className="button button-secondary" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '收起' : '管理品牌合作'}</button>
    </div>
    {open && <Management />}
  </section>
}

function Management() {
  const workspace = useWorkspace(load)
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const attempt = useRef(null)
  async function mutate(path, body, success) {
    const signature = JSON.stringify([path, body])
    if (attempt.current?.signature !== signature) attempt.current = {signature, key: crypto.randomUUID()}
    setBusy(true); setError(''); setMessage('')
    try {
      await collaborationMutation(path, body, attempt.current.key)
      attempt.current = null
      setMessage(success); workspace.retry()
    } catch (e) {
      setError(apiErrorMessage(e, '操作失败，请重试'))
      if (e.response?.status === 409) { attempt.current = null; workspace.retry() }
    } finally { setBusy(false) }
  }
  const data = workspace.data
  const project = data?.projects.find(p => String(p.id) === selected)
  return <>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {workspace.status !== 'success' ? <WorkspaceState {...workspace} /> : <>
      <p>开放候选只展示基本资料；批准意向后，该品牌账号才可进入项目协作。</p>
      <label className="field"><span>设置开放的项目</span><select value={selected} onChange={e => setSelected(e.target.value)}>
        <option value="">请选择项目</option>{data.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      {!data.projects.length && <p className="role-muted">暂无记录</p>}
      {project && <DiscoveryForm key={`${project.id}:${project.listing?.revision || 0}`} {...{project, brands:data.brands, busy, mutate}} />}
      <h4>合作意向审核</h4>
      {!data.interests.length && <p className="role-muted">暂无记录</p>}
      {data.interests.map(row => <InterestReview key={`${row.id}:${row.revision}`} row={row} busy={busy} mutate={mutate} />)}
    </>}
  </>
}

function DiscoveryForm({project, brands, busy, mutate}) {
  const [scope, setScope] = useState(project.listing?.scope || 'closed')
  const [accounts, setAccounts] = useState(project.listing?.brand_user_ids || [])
  const [types, setTypes] = useState(project.listing?.rights_types || [])
  const selectedAccounts = accounts.filter(id => brands.some(brand => brand.id === id))
  const toggle = (setter, value) => setter(current => current.includes(value) ? current.filter(x => x !== value) : [...current, value])
  return <form onSubmit={e => {
    e.preventDefault()
    mutate(`brand-discovery/${project.id}`, {
      scope, brand_user_ids: scope === 'selected' ? selectedAccounts : [], rights_types: scope === 'closed' ? [] : types,
      revision: project.listing?.revision ?? null,
    }, '品牌开放设置已保存')
  }}>
    <fieldset disabled={busy}>
      <legend>候选开放设置</legend>
      <label className="field"><span>品牌可见范围</span><select value={scope} onChange={e => setScope(e.target.value)}>
        <option value="closed">不开放</option><option value="selected">仅指定品牌账号</option><option value="space">当前空间的所有品牌账号</option>
      </select></label>
      {scope === 'selected' && <fieldset className="collab-checks"><legend>选择品牌账号</legend>
        {!brands.length && <p>暂无记录</p>}
        {brands.map(brand => <label key={brand.id}><input type="checkbox" checked={selectedAccounts.includes(brand.id)} onChange={() => toggle(setAccounts, brand.id)} />{brand.name}（#{brand.id}）</label>)}
      </fieldset>}
      {scope !== 'closed' && <fieldset className="collab-checks"><legend>对品牌展示的权益类别</legend>
        {rightsTypes.map(type => <label key={type}><input type="checkbox" checked={types.includes(type)} onChange={() => toggle(setTypes, type)} />{type}</label>)}
      </fieldset>}
      {scope !== 'closed' && <p className="role-muted">候选预览：{project.name} · {project.city || '城市待补齐'} · {project.schedule || '档期待补齐'}{types.length ? ` · ${types.join('、')}` : ''}</p>}
      <button type="submit" className="button button-primary" disabled={busy || (scope === 'selected' && !selectedAccounts.length)}>保存开放设置</button>
    </fieldset>
  </form>
}

function InterestReview({row, busy, mutate}) {
  const [note, setNote] = useState('')
  return <article className="collab-item">
    <h4>{row.project_name} · {row.brand_name || `账号 #${row.brand_user_id}`}</h4>
    <p>{brandInterestStates[row.status]}</p><p>{row.note}</p>
    {row.review_note && <p>审核说明：{row.review_note}</p>}
    {row.status === 'pending' && <>
      <label className="field"><span>审核说明（可选）</span><textarea value={note} maxLength={500} onChange={e => setNote(e.target.value)} /></label>
      <div className="collab-actions">{[['approve','批准并开通协作'], ['decline','不通过']].map(([decision,label]) =>
        <button key={decision} disabled={busy} type="button" className={`button button-${decision === 'approve' ? 'primary' : 'secondary'}`}
          onClick={() => mutate(`brand-interests/${row.id}/review`, {revision:row.revision, decision, note}, decision === 'approve' ? '已批准并开通项目协作' : '已记录审核结果')}>{label}</button>)}</div>
    </>}
  </article>
}
