import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import QRCode from 'qrcode'
vi.mock('qrcode', () => ({ default: { toCanvas: vi.fn(async () => {}) } }))
const loaded = await import('./SurveyShare').catch(() => ({}))
afterEach(() => { cleanup(); vi.restoreAllMocks() })
it('generates a local QR canvas for the actual public URL and copies that URL only', async () => {
  expect(loaded.default).toBeTypeOf('function')
  const clipboard = { writeText: vi.fn(async () => {}) }
  vi.stubGlobal('navigator', { clipboard })
  render(<loaded.default survey={{ public_path: '/q/real-token', published_version: 1 }} baseUrl="https://survey.example/" />)
  await waitFor(() => expect(QRCode.toCanvas).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), 'https://survey.example/q/real-token', expect.any(Object)))
  fireEvent.click(screen.getByRole('button', { name: '复制链接' }))
  await waitFor(() => expect(clipboard.writeText).toHaveBeenCalledWith('https://survey.example/q/real-token'))
  expect(screen.getByRole('button', { name: '下载二维码' })).toBeEnabled()
  vi.unstubAllGlobals()
})
