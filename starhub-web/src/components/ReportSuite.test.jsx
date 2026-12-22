import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import ReportSuite from './ReportSuite'
import { listReportSuites, analyzeReportSuite, retryReportSuite, downloadReportSuite } from '../api'

vi.mock('../api', () => ({ listReportSuites: vi.fn(), analyzeReportSuite: vi.fn(), retryReportSuite: vi.fn(), downloadReportSuite: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })
const response = data => ({ data: { data } })
const suite = { id: 7, version_id: 3, status: 'completed', data_status: '数据待补齐', files: [
  { key: 'R01', title: '市场背调与数据统计', name: 'report.xlsx', status: 'completed' },
  { key: 'R02', title: '艺人评估与项目分析报告', name: 'report.docx', status: 'completed', preview_status: 'completed' },
] }

it('loads persisted reports with single and archive download actions', async () => {
  listReportSuites.mockResolvedValue(response([suite]))
  render(<ReportSuite projectId={2} />)
  expect(await screen.findByText('市场背调与数据统计')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '打包下载' })).toBeEnabled()
  expect(screen.getByRole('button', { name: '下载 Excel' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'PDF文本预览' })).toBeEnabled()
  expect(listReportSuites).toHaveBeenCalledWith(2)
})

it('starts formal analysis once and refreshes the archive', async () => {
  listReportSuites.mockResolvedValueOnce(response([])).mockResolvedValue(response([suite]))
  let finish
  analyzeReportSuite.mockReturnValue(new Promise(resolve => { finish = resolve }))
  const user = userEvent.setup()
  render(<ReportSuite projectId={2} />)
  await screen.findByText('暂无记录')
  await user.dblClick(screen.getByRole('button', { name: '分析并生成五份报告' }))
  expect(analyzeReportSuite).toHaveBeenCalledTimes(1)
  finish(response({ result: { report_suite: suite } }))
  expect(await screen.findByText('市场背调与数据统计')).toBeInTheDocument()
})

it('retries failed files without starting a new analysis', async () => {
  const failed = { ...suite, status: 'partial', files: [{ ...suite.files[0], status: 'failed' }] }
  listReportSuites.mockResolvedValueOnce(response([failed])).mockResolvedValue(response([suite]))
  retryReportSuite.mockResolvedValue(response(suite))
  const user = userEvent.setup()
  render(<ReportSuite projectId={2} />)
  await user.click(await screen.findByRole('button', { name: '重试失败报告' }))
  await waitFor(() => expect(retryReportSuite).toHaveBeenCalledWith(2, 7))
  expect(analyzeReportSuite).not.toHaveBeenCalled()
  expect(await screen.findByRole('button', { name: '下载 Word' })).toBeEnabled()
})

it('shows retry on request failure and explains missing permission', async () => {
  listReportSuites.mockRejectedValueOnce(new Error('offline')).mockRejectedValue({ response: { status: 403 } })
  const user = userEvent.setup()
  render(<ReportSuite projectId={2} />)
  await user.click(await screen.findByRole('button', { name: '重试加载' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('缺少项目财务报告权限')
  expect(screen.getByRole('button', { name: '分析并生成五份报告' })).toBeDisabled()
})

it('downloads with authenticated API and revokes its temporary URL', async () => {
  listReportSuites.mockResolvedValue(response([suite]))
  downloadReportSuite.mockResolvedValue({ data: new Blob(['xlsx']) })
  const create = vi.fn(() => 'blob:report')
  const old = URL.createObjectURL; URL.createObjectURL = create
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const user = userEvent.setup()
  render(<ReportSuite projectId={2} />)
  await user.click(await screen.findByRole('button', { name: '下载 Excel' }))
  expect(downloadReportSuite).toHaveBeenCalledWith(2, 7, 'R01', false)
  expect(create).toHaveBeenCalled(); expect(click).toHaveBeenCalled()
  URL.createObjectURL = old; click.mockRestore()
})
