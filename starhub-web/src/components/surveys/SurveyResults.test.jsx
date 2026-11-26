import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import SurveyResults from './SurveyResults'
import * as api from '../../surveyApi'
vi.mock('../../surveyApi', () => Object.fromEntries(['listSurveySubmissions', 'getSurveyStats', 'exportSurvey', 'invalidateSurveySubmission'].map(key => [key, vi.fn()])))
const wrap = data => ({ data: { code: 0, data } })
const survey = { id: 2, published_version: 2, versions: [{ version: 1 }, { version: 2 }] }
beforeEach(() => {
  api.listSurveySubmissions.mockResolvedValue(wrap({ items: [], total: 0 }))
  api.getSurveyStats.mockResolvedValue(wrap({ valid_count: 0, invalid_count: 0, participant_count: 0, questions: [] }))
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals() })
it('keeps every reporting request scoped to one immutable version', async () => {
  render(<SurveyResults survey={survey} />)
  await screen.findByText('当前筛选范围暂无答卷。')
  const select = screen.getByLabelText('题目版本')
  expect([...select.options].map(o => o.value)).toEqual(['1', '2'])
  expect(api.getSurveyStats).toHaveBeenCalledWith(2, { version: 2, status: 'valid' })
  fireEvent.change(select, { target: { value: '1' } })
  fireEvent.click(screen.getByRole('button', { name: '应用筛选' }))
  await waitFor(() => expect(api.listSurveySubmissions).toHaveBeenLastCalledWith(2, { version: 1, status: 'valid' }))
})
it('downloads CSV and XLSX blobs using applied rather than unsubmitted filters', async () => {
  const create = vi.fn(() => 'blob:download')
  vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: vi.fn() })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  api.exportSurvey.mockResolvedValue({ data: new Blob(['actual export']) })
  render(<SurveyResults survey={survey} />)
  await screen.findByText('当前筛选范围暂无答卷。')
  fireEvent.change(screen.getByLabelText('答卷状态'), { target: { value: 'invalid' } })
  fireEvent.click(screen.getByRole('button', { name: '导出 CSV' }))
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1))
  expect(api.exportSurvey).toHaveBeenLastCalledWith(2, { version: 2, status: 'valid', format: 'csv' })
  fireEvent.click(screen.getByRole('button', { name: '导出 Excel' }))
  await waitFor(() => expect(click).toHaveBeenCalledTimes(2))
  expect(api.exportSurvey).toHaveBeenLastCalledWith(2, { version: 2, status: 'valid', format: 'xlsx' })
})
it('uses the selected version option labels for historical answers', async () => {
  api.listSurveySubmissions.mockResolvedValue(wrap({ total: 1, items: [{ id: 7, version: 1, masked_phone: '138****0000',
    phone_verified: false, status: 'valid', answers: { q: 'a' }, submitted_at: '2026-11-25T01:00:00Z' }] }))
  api.getSurveyStats.mockResolvedValue(wrap({ valid_count: 1, invalid_count: 0, participant_count: 1, questions: [
    { id: 'q', title: 'Historical question', type: 'single', answered_count: 1, skipped_count: 0,
      options: [{ id: 'a', label: 'Original label', count: 1, percentage: 100 }], average: null, values: [] },
  ] }))
  render(<SurveyResults survey={{ ...survey, published_version: 1 }} />)
  await screen.findByText('138****0000')
  fireEvent.click(screen.getByText('查看回答'))
  expect(screen.getAllByText('Original label')).toHaveLength(2)
})
