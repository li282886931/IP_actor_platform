import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../surveyApi'
vi.mock('../surveyApi', () => Object.fromEntries(['getPublicSurvey', 'identifySurveyPhone',
  'createSurveyPhoneChallenge', 'verifySurveyPhone', 'submitSurvey', 'getSurveyReceipt'].map(key => [key, vi.fn()])))
const loaded = await import('./PublicSurvey').catch(() => ({}))
const question = { id: 'q1', title: 'City', type: 'single', required: true,
  options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] }
const config = { title: 'Audience survey', description: 'Purpose', end_message: 'Thanks', phone_mode: 'self', phone_limit: 2,
  version: 1, collection_state: 'open', collector_name: 'Host', sms_configured: true,
  privacy_notice: '号码仅用于本问卷限次。', questions: [question] }
const wrap = data => ({ data: { code: 0, data } })
const mount = () => {
  expect(loaded.default).toBeTypeOf('function')
  return render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={['/q/token']}><Routes><Route path="/q/:token" element={<loaded.default />} /></Routes></MemoryRouter>)
}
async function identify() {
  await screen.findByText('Audience survey')
  fireEvent.click(screen.getByLabelText('A'))
  fireEvent.change(screen.getByLabelText('手机号'), { target: { value: '13800000000' } })
  fireEvent.click(screen.getByLabelText('我已阅读并同意手机号用途说明'))
  fireEvent.click(screen.getByRole('button', { name: '确认手机号' }))
  await screen.findByText(/138\*\*\*\*0000/)
}
beforeEach(() => {
  api.getPublicSurvey.mockResolvedValue(wrap(config))
  api.identifySurveyPhone.mockResolvedValue(wrap({ identity_token: 'identity', masked_phone: '138****0000', remaining: 2 }))
  api.submitSurvey.mockResolvedValue(wrap({ receipt_id: 'receipt', receipt_token: 'safe', remaining: 1, submitted_at: '2026-11-25T01:00:00Z', end_message: 'Thanks' }))
})
afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear() })
it('requires no account, renders consent and clears identity when the phone changes', async () => {
  localStorage.setItem('starhub-token', 'manager')
  mount()
  await identify()
  expect(api.getPublicSurvey).toHaveBeenCalledWith('token')
  expect(api.identifySurveyPhone).toHaveBeenCalledWith('token', { phone: '13800000000', consent: true })
  expect(screen.getByRole('button', { name: '提交答卷' })).toBeEnabled()
  expect(screen.getByLabelText('手机号')).toBeEnabled()
  expect(screen.getByLabelText('我已阅读并同意手机号用途说明')).toBeEnabled()
  fireEvent.change(screen.getByLabelText('手机号'), { target: { value: '13900000000' } })
  expect(screen.getByRole('button', { name: '提交答卷' })).toBeDisabled()
  expect(screen.getByLabelText('A')).toBeChecked()
})
it('retries an unknown timeout result with exactly the same key and payload and shows a safe receipt', async () => {
  api.submitSurvey.mockRejectedValueOnce({ code: 'ECONNABORTED' })
  mount()
  await identify()
  fireEvent.click(screen.getByRole('button', { name: '提交答卷' }))
  await screen.findByRole('button', { name: '确认提交结果' })
  expect(screen.getByLabelText('A')).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: '确认提交结果' }))
  await screen.findByText('提交成功')
  expect(api.submitSurvey.mock.calls[0]).toEqual(api.submitSurvey.mock.calls[1])
  expect(api.submitSurvey.mock.calls[0][1]).toEqual({ version: 1, identity_token: 'identity', submission_key: expect.any(String), answers: { q1: 'a' } })
  expect(screen.queryByText('identity')).not.toBeInTheDocument()
  expect(screen.queryByText('safe')).not.toBeInTheDocument()
})
it('keeps draft after SMS failures and verifies only the current challenge', async () => {
  api.getPublicSurvey.mockResolvedValue(wrap({ ...config, phone_mode: 'sms' }))
  api.createSurveyPhoneChallenge.mockRejectedValueOnce({ response: { status: 503, data: { detail: '短信不可用' } } })
  api.createSurveyPhoneChallenge.mockResolvedValueOnce(wrap({ challenge_id: 'c', expires_in: 300, retry_after: 0 }))
  api.verifySurveyPhone.mockResolvedValue(wrap({ identity_token: 'i', masked_phone: '138****0000', remaining: 2 }))
  mount()
  await screen.findByText('Audience survey')
  fireEvent.click(screen.getByLabelText('A'))
  fireEvent.change(screen.getByLabelText('手机号'), { target: { value: '13800000000' } })
  fireEvent.click(screen.getByLabelText('我已阅读并同意手机号用途说明'))
  fireEvent.click(screen.getByRole('button', { name: '发送验证码' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('短信不可用')
  expect(screen.getByLabelText('A')).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: '发送验证码' }))
  await screen.findByLabelText('短信验证码')
  fireEvent.change(screen.getByLabelText('短信验证码'), { target: { value: '123456' } })
  fireEvent.click(screen.getByRole('button', { name: '验证手机号' }))
  await waitFor(() => expect(api.verifySurveyPhone).toHaveBeenCalledWith('token', { challenge_id: 'c', code: '123456' }))
})
it.each(['not_started', 'paused', 'closed', 'archived', 'unavailable'])('does not allow submissions in %s state', async state => {
  api.getPublicSurvey.mockResolvedValue(wrap({ ...config, collection_state: state }))
  mount()
  await screen.findByText('Audience survey')
  expect(screen.getByRole('button', { name: '提交答卷' })).toBeDisabled()
  expect(api.submitSurvey).not.toHaveBeenCalled()
})
it('handles version conflict and reloads compatible answers without silently submitting', async () => {
  api.submitSurvey.mockRejectedValueOnce({ response: { status: 409, data: { detail: '问卷版本已更新，请重新加载' } } })
  mount()
  await identify()
  fireEvent.click(screen.getByRole('button', { name: '提交答卷' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('版本')
  expect(screen.getByLabelText('A')).toBeChecked()
  api.getPublicSurvey.mockResolvedValue(wrap({ ...config, version: 2 }))
  fireEvent.click(screen.getByRole('button', { name: '重新加载问卷' }))
  await waitFor(() => expect(screen.getByText('版本 2')).toBeInTheDocument())
  expect(screen.getByLabelText('A')).toBeChecked()
  expect(api.submitSurvey).toHaveBeenCalledTimes(1)
})
it('ignores late identify responses after changing the phone', async () => {
  let resolve
  api.identifySurveyPhone.mockImplementation(() => new Promise(done => { resolve = done }))
  mount()
  await screen.findByText('Audience survey')
  fireEvent.change(screen.getByLabelText('手机号'), { target: { value: '13800000000' } })
  fireEvent.click(screen.getByLabelText('我已阅读并同意手机号用途说明'))
  fireEvent.click(screen.getByRole('button', { name: '确认手机号' }))
  fireEvent.change(screen.getByLabelText('手机号'), { target: { value: '13900000000' } })
  await act(async () => resolve(wrap({ identity_token: 'old', masked_phone: '138****0000', remaining: 2 })))
  expect(screen.queryByText(/138\*\*\*\*0000/)).not.toBeInTheDocument()
})

it('accepts a legitimate unavailable response without a published version', async () => {
  api.getPublicSurvey.mockResolvedValue(wrap({ title: '问卷尚未发布', questions: [], version: null,
    collection_state: 'unavailable', collector_name: 'Host', sms_configured: false, privacy_notice: 'Purpose' }))
  mount()
  expect(await screen.findByText('当前问卷未开放填写，请联系收集方。')).toBeInTheDocument()
  expect(screen.queryByLabelText('手机号')).not.toBeInTheDocument()
})

it('freezes phone changes while a submission is in flight', async () => {
  let resolve
  api.submitSurvey.mockImplementation(() => new Promise(done => { resolve = done }))
  mount()
  await identify()
  fireEvent.click(screen.getByRole('button', { name: '提交答卷' }))
  expect(screen.getByLabelText('手机号')).toBeDisabled()
  await act(async () => resolve(wrap({ receipt_id: 'receipt', receipt_token: 'safe', remaining: 1,
    submitted_at: '2026-11-25T01:00:00Z', end_message: 'Thanks' })))
  await screen.findByText('提交成功')
})

it('invalidates identity when consent is withdrawn', async () => {
  mount()
  await identify()
  fireEvent.click(screen.getByLabelText('我已阅读并同意手机号用途说明'))
  expect(screen.getByRole('button', { name: '提交答卷' })).toBeDisabled()
  expect(screen.queryByText(/138\*\*\*\*0000/)).not.toBeInTheDocument()
})

it('locates required answer errors and keeps optional inputs', async () => {
  mount()
  await identify()
  fireEvent.click(screen.getByLabelText('B'))
  // Reload a new required question; stable answers stay checked.
  api.getPublicSurvey.mockResolvedValue(wrap({ ...config, version: 2, questions: [
    question, { id: 'text', type: 'long_text', title: 'Feedback', required: true, max_length: 2000 },
  ] }))
  fireEvent.click(screen.getByRole('button', { name: '重新加载问卷' }))
  await screen.findByLabelText('Feedback')
  fireEvent.click(screen.getByRole('button', { name: '提交答卷' }))
  expect(await screen.findByText('请填写此必填题。')).toBeInTheDocument()
  expect(screen.getByLabelText('B')).toBeChecked()
  expect(api.submitSurvey).not.toHaveBeenCalled()
})
