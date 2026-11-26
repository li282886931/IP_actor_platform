import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../surveyApi'
vi.mock('../surveyApi', () => Object.fromEntries(['listSurveys', 'createSurvey', 'getSurvey', 'saveSurvey',
  'publishSurvey', 'changeSurveyState', 'copySurvey', 'listSurveySubmissions', 'getSurveyStats',
  'exportSurvey', 'invalidateSurveySubmission'].map(key => [key, vi.fn()])))
vi.mock('qrcode', () => ({ default: { toCanvas: vi.fn(async () => {}) } }))
const loaded = await import('./SurveyManagement').catch(() => ({}))
const config = { title: 'Audience survey', description: '', end_message: 'Thanks', project_id: null,
  phone_mode: 'self', phone_limit: 1, start_at: null, end_at: null, questions: [
    { id: 'q1', title: 'City', type: 'single', required: true, description: '', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
  ] }
const detail = { id: 2, status: 'draft', revision: 1, public_token: 't', public_path: '/q/t',
  published_version: null, draft_config: config, published_config: null, versions: [], valid_count: 0, invalid_count: 0, participant_count: 0 }
const wrap = data => ({ data: { code: 0, data } })
const mount = (path = '/operations/surveys/2') => {
  expect(loaded.default).toBeTypeOf('function')
  return render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={[path]}><Routes>
    <Route path="/operations/surveys/:id?" element={<loaded.default />} />
  </Routes></MemoryRouter>)
}
beforeEach(() => {
  api.listSurveys.mockResolvedValue(wrap({ items: [detail], total: 1, sms_configured: false, public_base_url: 'https://survey.example' }))
  api.getSurvey.mockResolvedValue(wrap(detail))
  api.saveSurvey.mockImplementation(async (id, body) => wrap({ ...detail, revision: 2, draft_config: body.config }))
  api.publishSurvey.mockResolvedValue(wrap({ ...detail, status: 'published', published_version: 1 }))
  api.listSurveySubmissions.mockResolvedValue(wrap({ items: [], total: 0 }))
  api.getSurveyStats.mockResolvedValue(wrap({ valid_count: 0, invalid_count: 0, participant_count: 0, questions: [] }))
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('loads a wrapped management list and navigates to the optional id editor', async () => {
  mount('/operations/surveys')
  await screen.findByText('Audience survey')
  fireEvent.click(screen.getByRole('button', { name: '编辑 · Audience survey' }))
  expect(await screen.findByLabelText('问卷标题')).toHaveValue('Audience survey')
})
it('edits, duplicates and reorders stable ids and saves a revisioned configuration', async () => {
  mount()
  await screen.findByLabelText('问卷标题')
  fireEvent.change(screen.getByLabelText('问卷标题'), { target: { value: 'Changed' } })
  fireEvent.click(screen.getByRole('button', { name: '复制题目 1' }))
  fireEvent.click(screen.getByRole('button', { name: '上移题目 2' }))
  fireEvent.click(screen.getByRole('button', { name: '保存草稿' }))
  await waitFor(() => expect(api.saveSurvey).toHaveBeenCalled())
  const saved = api.saveSurvey.mock.calls[0][1]
  expect(saved.revision).toBe(1)
  expect(saved.config.title).toBe('Changed')
  expect(saved.config.questions[1].id).toBe('q1')
  expect(saved.config.questions[0].id).not.toBe('q1')
  expect(saved.config.questions[0].options[0].id).not.toBe('a')
})
it('blocks invalid publication and unavailable SMS without discarding edits', async () => {
  mount()
  await screen.findByLabelText('问卷标题')
  fireEvent.change(screen.getByLabelText('身份方式'), { target: { value: 'sms' } })
  fireEvent.click(screen.getByRole('button', { name: '发布版本' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('短信')
  expect(api.publishSurvey).not.toHaveBeenCalled()
  expect(screen.getByLabelText('问卷标题')).toHaveValue('Audience survey')
})
it('locks published phone rules and previews without any public mutation', async () => {
  api.getSurvey.mockResolvedValue(wrap({ ...detail, status: 'published', published_version: 1, published_config: config }))
  mount()
  expect(await screen.findByLabelText('身份方式')).toBeDisabled()
  expect(screen.getByLabelText('每手机号总次数')).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: '预览' }))
  expect(await screen.findByText('预览不会提交答卷或消耗次数。')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '提交答卷' })).not.toBeInTheDocument()
})
it('shows honest empty reporting and sends version status and time filters', async () => {
  mount()
  await screen.findByLabelText('问卷标题')
  fireEvent.click(screen.getByRole('button', { name: '答卷与统计' }))
  expect(await screen.findByText('当前筛选范围暂无答卷。')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('答卷状态'), { target: { value: 'all' } })
  fireEvent.change(screen.getByLabelText('提交开始时间（北京时间）'), { target: { value: '2026-11-01T09:00' } })
  fireEvent.click(screen.getByRole('button', { name: '应用筛选' }))
  await waitFor(() => expect(api.getSurveyStats).toHaveBeenLastCalledWith(2, expect.objectContaining({ status: 'all', start_at: '2026-11-01T09:00:00+08:00' })))
})
it('masks phones, renders answer labels and invalidates with a reason', async () => {
  api.listSurveySubmissions.mockResolvedValue(wrap({ total: 1, items: [
    { id: 7, version: 1, masked_phone: '138****0000', phone_verified: false, status: 'valid', submitted_at: '2026-11-25T00:00:00Z', answers: { q1: 'a' } },
  ] }))
  api.invalidateSurveySubmission.mockResolvedValue(wrap({}))
  mount()
  await screen.findByLabelText('问卷标题')
  fireEvent.click(screen.getByRole('button', { name: '答卷与统计' }))
  const row = await screen.findByText('138****0000')
  expect(row).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '标为无效 · 7' }))
  fireEvent.change(screen.getByLabelText('无效原因'), { target: { value: '重复回答' } })
  fireEvent.click(screen.getByRole('button', { name: '确认标为无效' }))
  await waitFor(() => expect(api.invalidateSurveySubmission).toHaveBeenCalledWith(2, 7, { status: 'invalid', reason: '重复回答' }))
})

it('retains the saved revision when saving succeeds but publication fails', async () => {
  api.publishSurvey.mockRejectedValueOnce({ response: { status: 503, data: { detail: '发布暂不可用' } } })
  mount()
  await screen.findByLabelText('问卷标题')
  fireEvent.click(screen.getByRole('button', { name: '发布版本' }))
  fireEvent.click(screen.getByRole('button', { name: '确认发布' }))
  await screen.findByText('发布暂不可用')
  fireEvent.click(screen.getByRole('button', { name: '确认发布' }))
  await waitFor(() => expect(api.saveSurvey).toHaveBeenCalledTimes(2))
  expect(api.saveSurvey.mock.calls[1][1].revision).toBe(2)
})

it('allows archiving an unpublished draft', async () => {
  api.changeSurveyState.mockResolvedValue(wrap({ ...detail, status: 'archived', revision: 2 }))
  mount()
  await screen.findByLabelText('问卷标题')
  fireEvent.click(screen.getByRole('button', { name: '归档' }))
  fireEvent.click(screen.getByRole('button', { name: '确认继续' }))
  await waitFor(() => expect(api.changeSurveyState).toHaveBeenCalledWith(2, { revision: 1, action: 'archive' }))
})

it('loads an id when mounted under the parents wildcard route', async () => {
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={['/operations/surveys/2']}>
    <Routes><Route path="/operations/surveys/*" element={<loaded.default />} /></Routes>
  </MemoryRouter>)
  expect(await screen.findByLabelText('问卷标题')).toHaveValue('Audience survey')
  expect(api.getSurvey).toHaveBeenCalledWith('2')
})
