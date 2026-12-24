import { TextEncoder } from 'node:util'
import { afterEach, expect, it, vi } from 'vitest'
import { runHarnessStream } from './harnessStream'
import { apiErrorMessage } from './httpClient'

it('retains an attachment parsing reason through the UI error formatter', async () => {
  const reason='扫描件请先进行文字识别（OCR），再上传。'
  const reader={read:async()=>({value:new TextEncoder().encode('data: '+JSON.stringify({event:'error',status:422,message:reason})+'\n\n'),done:false}),cancel:async()=>{},releaseLock(){}}
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,headers:{get:()=>'text/event-stream'},body:{getReader:()=>reader}}))
  const result=runHarnessStream({}, {headers:{},signal:new AbortController().signal,onProgress:vi.fn()}).catch(apiErrorMessage)
  expect(await result).toBe(reason)
})

afterEach(() => vi.unstubAllGlobals())

it('decodes split UTF-8 events and only emits progress and tool updates', async () => {
  const progress = { event: 'progress', message: '读取项目资料' }
  const tool = { event: 'tool', message: '调用场馆接口' }
  const answer = { project_id: 7, answer: '已核对' }
  const encode = new TextEncoder()
  const first = encode.encode(`data: ${JSON.stringify(progress)}\r\n\r\n`)
  const boundary = encode.encode('data: {"event":"progress","message":"').length + 1
  const chunks = [first.slice(0, boundary), first.slice(boundary),
    encode.encode(`: keep-alive\n\ndata: {"event":"thought","message":"ignore"}\n\ndata: ${JSON.stringify(tool)}\n\ndata: ${JSON.stringify({ event: 'final', data: answer })}\n\n`)]
  const reader = {
    read: vi.fn(async () => chunks.length ? { value: chunks.shift(), done: false } : { done: true }),
    cancel: vi.fn().mockResolvedValue(), releaseLock: vi.fn(),
  }
  const fetch = vi.fn().mockResolvedValue({
    ok: true, headers: { get: () => 'text/event-stream; charset=utf-8' },
    body: { getReader: () => reader },
  })
  vi.stubGlobal('fetch', fetch)
  const onProgress = vi.fn()
  await expect(runHarnessStream({ project_id: 7 }, {
    headers: { 'X-Tenant-Id': '3' }, signal: new AbortController().signal, onProgress,
  })).resolves.toEqual(answer)
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/agent/harness'), expect.objectContaining({
    headers: expect.objectContaining({ Accept: 'text/event-stream', 'X-Tenant-Id': '3' }),
  }))
  expect(onProgress.mock.calls).toEqual([[{ type: 'progress', message: progress.message }], [{ type: 'tool', message: tool.message }]])
  expect(reader.releaseLock).toHaveBeenCalled()
})
