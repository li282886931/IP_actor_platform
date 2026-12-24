import { useId, useRef, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import DecisionPlatform from './DecisionPlatform'
import { getBrandWorkspace } from '../api'
import PersonalInbox from '../components/PersonalInbox'
import { useWorkspace, WorkspaceState } from './workspaceSupport'
import { apiErrorMessage } from '../httpClient'
import { collaborationMutation } from '../collaborationApi'
import CollaborationWorkspace from './CollaborationWorkspace'
import BrandAudience from './BrandAudience'
import BrandMaterialsTable from '../components/BrandMaterialsTable'
import { brandInterestStates, brandMatchGoals, brandMatchAudience, brandMatchDraft, filterBrandCandidates, mergeBrandCandidates, rightsTypes } from '../../../ip_actor_uniapp_x/services/brand'
import BrandRightsSummary from '../components/BrandRightsSummary'
import './brandCandidates.css'
import DateRangeFilter from '../components/DateRangeFilter'

const goals = {
  awareness: '核验渠道发布记录、品牌露出位置、触达口径与去重方法；曝光数据待接入。',
  engagement: '核验现场互动、品牌体验参与记录、有效参与定义与授权范围；互动数据待接入。',
  conversion: '核验转化归因、核销记录、统计周期与退款剔除规则；转化数据待接入。',
}
export function BrandInterestHistory({ interests = [], projectId }) {
  const rows = interests.filter(row => !projectId || row.project_id === Number(projectId))
  return rows.length > 0 && <section aria-label="合作意向记录">
    <h4>合作意向记录</h4>
    {rows.map(row => <article key={row.id} className="role-project-review">
      <strong>{row.project_name || '已提交意向的项目'} · {brandInterestStates[row.status]}</strong>
      {row.review_note && <p>审核说明：{row.review_note}</p>}
    </article>)}
  </section>
}

function BrandInterestForm({ projectId, interest, onSubmitted }) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const attempt = useRef(null)
  async function submit(e) {
    e.preventDefault()
    const text = note.trim()
    if (!text || busy) return
    if (attempt.current?.text !== text) attempt.current = {text, key:crypto.randomUUID()}
    setBusy(true); setError('')
    try {
      await collaborationMutation('brand-interests', { project_id:projectId, note:text }, attempt.current.key)
      onSubmitted()
    } catch (e) { setError(apiErrorMessage(e, '提交失败，请重试')) }
    finally { setBusy(false) }
  }
  if (interest?.status === 'pending') return <p role="status">合作意向已提交，待审核</p>
  return <>
    {interest?.status === 'declined' && <p>上次意向未通过{interest.review_note ? `：${interest.review_note}` : '。'}</p>}
    {!open ? <button className="button button-primary" type="button" onClick={() => setOpen(true)}>{interest ? '重新提交合作意向' : '提交合作意向'}</button>
      : <form onSubmit={submit}>
        <label className="field"><span>合作意向说明</span><textarea required maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></label>
        <p className="role-muted">请简述合作目标，审核通过后可填写正式需求。</p>
        {error && <p role="alert">{error}</p>}
        <button className="button button-primary" type="submit" disabled={busy || !note.trim()}>{busy ? '提交中…' : '确认提交意向'}</button>
        <button className="button button-secondary" type="button" disabled={busy} onClick={() => setOpen(false)}>取消</button>
      </form>}
  </>
}
export default function BrandWorkspace({ mode = 'overview', currentUser }) {
  const [params] = useSearchParams()
  const [reviewProject, setReviewProject] = useState()
  if (mode === 'evidence' && params.get('view') === 'rights') return <Navigate replace to="/partnership/valuation" />
  if (['evidence', 'draft', 'receipt'].includes(mode)) return <div className="page-stack">
    {mode !== 'evidence' && <nav className="inline-actions" aria-label="品牌需求">
      <Link className="button button-secondary" to="/partnership/opportunities">返回合作候选</Link>
      <Link className="button button-secondary" to={mode === 'draft' ? '/workbench/BR04' : '/collaboration'}>{mode === 'draft' ? '查看发送回执' : '查看品牌协作'}</Link>
    </nav>}
    <CollaborationWorkspace role="Brand" currentUser={currentUser} view={mode} initialProject={params.get('project')}
      itemKind={mode === 'evidence' ? 'rights' : 'brand_demand'} />
  </div>
  if (mode === 'audience' || mode === 'audience-sources') return <BrandAudience initialSources={mode === 'audience-sources'} />
  if (['valuation', 'split', 'review', 'match'].includes(mode)) return <div className="page-stack">
    <nav className="inline-actions" aria-label="品牌权益相关页面"><Link to="/partnership/valuation">权益估值</Link>{' · '}
      <Link to="/workbench/BR10">现金与实物拆分</Link>{' · '}<Link to="/workbench/BR11">交付复盘</Link>{' · '}<Link to="/partnership/evidence">查看验收记录</Link></nav>
    {mode === 'match' && <BrandProjectData mode="filters" />}
    <DecisionPlatform role="Brand" mode="valuation" recordKind={mode === 'match' ? 'brand_match' : 'sponsorship'}
      onProjectChange={mode === 'review' ? setReviewProject : undefined}
      titleOverride={{split:'权益估值与现金实物拆分',review:'品牌 ROI 与权益交付复盘',match:'品牌受众匹配与合作筛选'}[mode]} />
    {mode === 'review' && reviewProject && <CollaborationWorkspace role="Brand" currentUser={currentUser} view="evidence" itemKind="rights" projectScope={reviewProject} />}
  </div>
  return <BrandProjectData mode={mode}/>
}
export function BrandProjectData({mode, matchDraftKey}) {
  const workspace = useWorkspace(getBrandWorkspace)
  const [draft,setDraft] = useState(() => {
    try { return brandMatchDraft(matchDraftKey ? JSON.parse(localStorage.getItem(matchDraftKey)) : null) }
    catch { return brandMatchDraft(null) }
  })
  const [savedNotice,setSavedNotice] = useState('')
  const [goal, setGoal] = useState('awareness')
  const [searchInput, setSearchInput] = useState('')
  const [query, setQuery] = useState('')
  const [onlySaved, setOnlySaved] = useState(false)
  const [filters, setFilters] = useState(() => matchDraftKey ? draft.filters : {})
  const [favoriteError, setFavoriteError] = useState('')
  const [saving, setSaving] = useState(false)
  const attempt = useRef(null)
  const id = useId()
  if (workspace.status !== 'success') return <WorkspaceState {...workspace} />
  const { projects = [], discovery = [], interests = [], personal, favorites = [] } = workspace.data || {}
  const candidates = mergeBrandCandidates(matchDraftKey ? [] : discovery, projects)
  const interestByProject = new Map(interests.map(row => [row.project_id, row]))
  const savedByProject = new Map(favorites.map(row => [row.project_id, row]))
  const visible = filterBrandCandidates(candidates, query, filters).filter(p => !onlySaved || savedByProject.has(p.id))
  const hasFilters = Boolean(searchInput || query || onlySaved || Object.values(filters).some(Boolean))
  const updateFilter = (key, value) => setFilters(old => ({...old, [key]: value}))
  function clearFilters() {
    setSearchInput(''); setQuery(''); setOnlySaved(false); setFilters({})
  }
  async function favorite(project) {
    const saved = savedByProject.get(project.id)
    const signature = `${project.id}:${saved?.revision || 0}`
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() }
    setSaving(true); setFavoriteError('')
    try {
      await collaborationMutation('personal', { type: 'favorite', record_key: `project:${project.id}`,
        ...(saved ? { revision: saved.revision, remove: true } : { payload: { target_type: 'project', target_id: String(project.id) } }) }, attempt.current.key)
      attempt.current = null
      workspace.retry()
    } catch (error) {
      setFavoriteError(apiErrorMessage(error, '收藏操作失败，请重试'))
      if (error.response?.status === 409) { attempt.current = null; workspace.retry() }
    } finally { setSaving(false) }
  }
  return <div className="page-stack role-workspace">
    {mode !== 'filters' && <section className="page-lead"><div><h2>{{overview:'品牌合作工作台',guide:'品牌合作指引与结果'}[mode] || '合作候选'}</h2><p>围绕目标受众和可验收权益评估合作。候选项目尚不代表签约。</p></div><Link className="button button-secondary" to="/partnership/audience">查看受众资料</Link></section>}
    {mode === 'overview' && <PersonalInbox personal={personal} role="Brand" data={workspace.data} />}
    {['overview', 'guide'].includes(mode) && <section className="panel"><details open={mode === 'guide' || undefined}>
      <summary>品牌合作三步指引</summary><ol><li>选择合作目标和品类</li><li>选择项目及受众条件</li><li>核对权益与来源后提交需求</li></ol>
      <Link to={mode === 'overview' ? '/workbench/BR07' : '/partnership/opportunities'}>{mode === 'overview' ? '打开品牌合作指引' : '查看合作候选'}</Link>
    </details></section>}
    {mode === 'overview' && <nav className="inline-actions" aria-label="品牌下一步"><Link to="/partnership/opportunities">合作候选（{candidates.length}）</Link><Link to="/partnership/evidence">权益交付与验收</Link></nav>}
    {mode !== 'overview' && <>{mode !== 'filters' && <section className="panel brand-goal-panel"><div className="panel-heading"><h3>合作目标与验收口径</h3>
      <label className="field"><span>合作目标</span><select aria-label="合作目标" value={goal} onChange={e => setGoal(e.target.value)}><option value="awareness">品牌认知</option><option value="engagement">现场互动</option><option value="conversion">销售转化</option></select></label></div><p>{goals[goal]}</p>
      <p className="role-disclosure">权益清单、签约金额与效果指标需由真实合作材料补齐。</p></section>}
    <section className="panel brand-candidates" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>受众与合作权益</h3>
      {matchDraftKey && <><fieldset><legend>品牌目标</legend><div className="bp-actions">{brandMatchGoals.map(goal=><label className="brand-candidate-saved" key={goal}><input type="checkbox" checked={draft.goals.includes(goal)} onChange={e=>setDraft(old=>({...old,goals:e.target.checked?[...old.goals,goal]:old.goals.filter(item=>item!==goal)}))}/>{goal}</label>)}</div></fieldset>
      <fieldset><legend>目标客群</legend><div className="bp-actions">{brandMatchAudience.map(([key,label])=><label className="brand-candidate-field" key={key}><span>{label}</span><input maxLength={120} value={draft.audience[key]} onChange={e=>setDraft(old=>({...old,audience:{...old.audience,[key]:e.target.value}}))}/></label>)}</div></fieldset>
      <p>数据来源：单独核验授权画像和问卷，记录样本量与统计周期。客群偏好不参与评分。</p></>}
      <div className="brand-candidate-filters" role="group" aria-label="合作候选筛选" aria-describedby={`${id}-hint`}>
        <form className="brand-candidate-search" onSubmit={e => { e.preventDefault(); setQuery(searchInput.trim()) }}>
          <label className="brand-candidate-field">
            <span>搜索合作项目</span>
            <span className="brand-candidate-search-box">
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="5.75"/><path d="m15 15 4.5 4.5"/></svg>
              <input type="search" value={searchInput} onChange={e => setSearchInput(e.target.value)} placeholder="项目、城市或艺人" />
            </span>
          </label>
          <button type="submit" className="button button-primary brand-candidate-submit">搜索</button>
        </form>
        <label className="brand-candidate-field"><span>预算上限（元）</span><input type="number" min="0" placeholder="不限" value={filters.budget ?? ''} onChange={e => updateFilter('budget',e.target.value)} /></label>
        <label className="brand-candidate-field"><span>权益类型</span><select value={filters.type ?? ''} onChange={e => updateFilter('type',e.target.value)}><option value="">全部</option>{rightsTypes.map(type => <option key={type}>{type}</option>)}</select></label>
        <DateRangeFilter start={filters.start} end={filters.end}
          onChange={(start,end)=>setFilters(old=>({...old,start,end}))} />
        <div className="brand-candidate-actions">
          <label className="brand-candidate-saved"><input type="checkbox" checked={Boolean(filters.includeUnquoted)} onChange={e => updateFilter('includeUnquoted',e.target.checked)} />同时查看待报价项目</label>
          <label className="brand-candidate-saved"><input type="checkbox" checked={onlySaved} onChange={e => setOnlySaved(e.target.checked)} />只看收藏</label>
          <button type="button" className="button button-secondary brand-candidate-reset" disabled={!hasFilters} onClick={clearFilters}>清除筛选</button>
        </div>
        <p id={`${id}-hint`} className="brand-candidate-hint">预算按已共享报价匹配。没有报价的项目可勾选查看；缺档期的项目仅在未指定日期时显示。</p>
      </div>
      {matchDraftKey && <div className="bp-actions"><button type="button" className="button button-secondary" onClick={()=>{try{localStorage.setItem(matchDraftKey,JSON.stringify(brandMatchDraft({...draft,filters})));setSavedNotice('筛选草稿已保存在此设备。')}catch{setSavedNotice('保存失败，请重试')}}}>保存草稿</button><span role="status">{savedNotice}</span></div>}
      <div className="brand-candidate-results">
        <span>合作候选</span>
        <span className="section-count" role="status">{visible.length} 个项目</span>
      </div>
      {favoriteError && <p role="alert">{favoriteError}</p>}
      {!visible.length && <div className="brand-candidate-empty"><p>暂无记录</p>
        <p>{candidates.length ? '没有符合当前条件的项目，可调整或清除筛选。' : '当前空间暂无向本账号开放的品牌候选项目。'}</p></div>}
      {visible.map(p => <article className="role-project-review" key={p.id}>
        <h4>{p.name}</h4><p>{[p.city || '城市待补齐', p.can_collaborate && (p.artist_name || '艺人待补齐'), p.schedule || '档期待补齐'].filter(Boolean).join(' · ')}</p>
        {!!p.rights_types?.length && <p>开放权益类别：{p.rights_types.join('、')}</p>}
        {!(p.rights || []).some(right => typeof right.amount === 'number') && <p className="role-muted">尚无已共享报价</p>}
        <div className="bp-actions">
          <button type="button" className="button button-secondary" disabled={saving} onClick={()=>favorite(p)}>{savedByProject.has(p.id)?'取消收藏':'收藏候选'}</button>
          {p.can_collaborate && <><Link className="button button-secondary" to={`/workbench/BR08?project=${p.id}`}>评估此项目</Link>
          <Link className="button button-primary" to={`/workbench/BR03?project=${p.id}`}>填写合作需求</Link></>}
        </div>
        {!p.can_collaborate && <BrandInterestForm projectId={p.id} interest={interestByProject.get(p.id)} onSubmitted={workspace.retry} />}
        {p.can_collaborate && <details><summary>展开权益与资料来源</summary><div className="role-review-content">
          <BrandMaterialsTable facts={p.facts || []} projectName={p.name} />
          <BrandRightsSummary rights={p.rights || []} />
        </div></details>}
      </article>)}
      {mode !== 'filters' && <Link to="/workbench/BR08">品牌受众匹配与合作筛选</Link>}</section></>}
  </div>
}
