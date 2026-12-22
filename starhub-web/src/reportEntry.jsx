import React from 'react'
import { createRoot } from 'react-dom/client'
import ReportSuite from './components/ReportSuite'

// Compatibility entry for an existing immutable Web release. Normal builds
// already render ReportSuite inside ProjectDetail and never receive a duplicate.
export function attachReports() {
  let mounted = null
  let queued = false
  let stopped = false
  function clear() {
    if (!mounted) return
    const previous = mounted; mounted = null
    previous.root.unmount(); previous.host.remove()
  }
  function update() {
    queued = false
    if (stopped) return
    const match = /^\/projects\/(\d+)\/?$/.exec(location.pathname)
    const detail = document.querySelector('.project-detail-page')
    const projectId = Number(match?.[1] || 0)
    if (!projectId || !detail) { clear(); return }
    if (mounted?.projectId === projectId && mounted.host.isConnected) return
    clear()
    if (detail.querySelector('.report-suite')) return
    const heading = detail.querySelector('.page-lead')
    if (!heading) return
    const host = document.createElement('div')
    host.className = 'report-suite-entry'
    heading.after(host)
    const root = createRoot(host)
    mounted = {root,host,projectId}
    root.render(<ReportSuite key={projectId} projectId={projectId} />)
  }
  function schedule() {
    if (queued || stopped) return
    queued = true; queueMicrotask(update)
  }
  const observer = new MutationObserver(schedule)
  observer.observe(document.getElementById('root') || document.body, {childList:true,subtree:true})
  window.addEventListener('popstate', schedule)
  schedule()
  return () => { stopped = true; observer.disconnect(); window.removeEventListener('popstate',schedule); clear() }
}
