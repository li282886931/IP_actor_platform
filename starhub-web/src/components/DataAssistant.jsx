import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import API from '../api'
import { getAuthHeaders, apiErrorMessage } from '../httpClient'
import { draftKey } from '../../../ip_actor_uniapp_x/services/domain'
import HarnessChat from './HarnessChat'
import {Link} from 'react-router-dom'

export function AssistantTab({ open, onOpen }) {
  return <button type="button" className="pen-assistant-tab" aria-label="数据助手" aria-haspopup="dialog"
    aria-expanded={open} aria-controls={open ? 'pen-data-assistant' : undefined} onClick={onOpen}>
    <span aria-hidden="true">数据助手</span>
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m10 3-5 5 5 5" /></svg>
  </button>
}

export function AssistantDrawer({ onClose, children }) {
  const drawer = useRef(null)
  function dismiss() {
    drawer.current.close?.()
    onClose()
  }
  useEffect(() => {
    const element = drawer.current
    if (element.showModal) element.showModal()
    else element.setAttribute('open', '')
    return () => { if (element.open && element.close) element.close() }
  }, [])
  return createPortal(<dialog ref={drawer} id="pen-data-assistant" className="pen-assistant" aria-labelledby="pen-assistant-title"
    onCancel={e => { e.preventDefault(); dismiss() }} onClick={e => { if (e.target === e.currentTarget) dismiss() }}>
    <div className="pen-assistant-inner">
      <header className="pen-assistant-heading">
        <div><h2 id="pen-assistant-title">锐音场 · 数据助手</h2><p>可直接使用通用问答；选择已授权项目后可查询项目资料</p></div>
        <button type="button" className="pen-assistant-close" aria-label="关闭" onClick={dismiss}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
      </header>
      {children}
    </div>
  </dialog>, document.body)
}

export function AssistantProjectPicker({ storageKey, preferredProject }) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ status: 'loading', projects: [] })
  const [selected, setSelected] = useState(() => preferredProject || Number(localStorage.getItem(storageKey) || 0))
  useEffect(() => {
    const controller = new AbortController()
    const options = { headers: getAuthHeaders(), signal: controller.signal }
    API.get('/decision/workspace', options).then(response => {
      const projects = response.data.data.projects || []
      if (!controller.signal.aborted) setState({ status: 'ready', projects })
    }).catch(error => {
      if (!controller.signal.aborted) setState({ status: 'error', projects: [], error: apiErrorMessage(error, '加载失败，请重试') })
    })
    return () => controller.abort()
  }, [attempt])
  const project = state.projects.find(item => item.id === selected)
  if (state.status === 'loading') return <p className="pen-assistant-empty" role="status">正在加载已授权项目…</p>
  if (state.status === 'error') return <div className="pen-assistant-empty" role="alert">{state.error}{' '}
    <button type="button" className="button button-secondary" onClick={() => {
      setState({ status: 'loading', projects: [] }); setAttempt(n => n + 1)
    }}>重试</button><HarnessChat /></div>
  if (!state.projects.length) return <HarnessChat />
  return <>
    <label className="pen-assistant-project">当前项目<select value={project?.id || ''} onChange={event => {
      const id = Number(event.target.value)
      setSelected(id); localStorage.setItem(storageKey, String(id))
    }}><option value="">通用问答（不使用项目）</option>{state.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    {project ? <HarnessChat key={project.id} projectId={project.id} /> : <HarnessChat key="general" />}
  </>
}

export default function DataAssistant({ role, user, tenant, path }) {
  const [open, setOpen] = useState(false)
  const projectId = Number(/^\/projects\/(\d+)\/?$/.exec(path)?.[1] || 0)
  return <>
    {createPortal(<AssistantTab open={open} onOpen={() => setOpen(true)} />, document.body)}
    {open && <AssistantDrawer onClose={() => setOpen(false)}>
      {role==='Organizer' && <Link className="button button-secondary" to="/workbench/B02?input=voice" onClick={()=>setOpen(false)}>语音填写新项目</Link>}
      {role === 'Admin' ? <HarnessChat />
        : <AssistantProjectPicker preferredProject={projectId} storageKey={draftKey(user, tenant, 'project')} />}
    </AssistantDrawer>}
  </>
}
