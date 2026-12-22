import { afterEach, expect, it, vi } from 'vitest'
import { waitFor } from '@testing-library/react'
import { attachReports } from './reportEntry'
import { listReportSuites } from './api'
vi.mock('./api',()=>({listReportSuites:vi.fn(),analyzeReportSuite:vi.fn(),retryReportSuite:vi.fn(),downloadReportSuite:vi.fn()}))
let dispose
afterEach(()=>{dispose?.();dispose=null;document.body.innerHTML='';vi.clearAllMocks()})
it('adds the real report component to the existing project page',async()=>{
  listReportSuites.mockResolvedValue({data:{data:[]}})
  history.replaceState({},'', '/projects/7')
  document.body.innerHTML='<div id="root"><div class="project-detail-page"><section class="page-lead"></section></div></div>'
  dispose=attachReports()
  await waitFor(()=>expect(document.querySelector('.report-suite')).not.toBeNull())
  await waitFor(()=>expect(listReportSuites).toHaveBeenCalledWith(7))
  history.replaceState({},'', '/projects/8');window.dispatchEvent(new PopStateEvent('popstate'))
  await waitFor(()=>expect(listReportSuites).toHaveBeenCalledWith(8))
  expect(document.querySelectorAll('.report-suite-entry')).toHaveLength(1)
})
it('does not duplicate a report component in a full app build or mount on a login page',async()=>{
  history.replaceState({},'', '/projects/7')
  document.body.innerHTML='<div id="root"><div class="project-detail-page"><section class="page-lead"></section><article class="report-suite"></article></div></div>'
  dispose=attachReports();await new Promise(resolve=>setTimeout(resolve,10))
  expect(document.querySelector('.report-suite-entry')).toBeNull()
  expect(listReportSuites).not.toHaveBeenCalled()
})
