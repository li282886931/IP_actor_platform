import { API_BASE_URL, handleApiFailure } from './httpClient'

export async function runHarnessStream(payload, { headers, signal, onProgress }) {
  const path = '/agent/harness'
  const scope = { path, token: headers.Authorization?.slice(7), tenantId: headers['X-Tenant-Id'] }
  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(), 240000)
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(payload), signal: controller.signal,
    })
    if (!response.ok) {
      const data = await response.json().catch(() => ({}))
      throw handleApiFailure(Object.assign(new Error(), { response: { status: response.status, data } }), scope)
    }
    if (!response.headers.get('content-type')?.includes('text/event-stream')) {
      const body = await response.json()
      if (body.code === 0 && body.data) return body.data
      throw new Error('返回数据不完整，可重试。')
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const events = buffer.split(/\r?\n\r?\n/)
        buffer = events.pop()
        for (const text of events) {
          const line = text.split(/\r?\n/).find(line => line.startsWith('data:'))
          if (!line) continue
          const event = JSON.parse(line.slice(5))
          if (event.event === 'error') throw Object.assign(new Error(event.message), {
            statusCode: event.status, response: {status: event.status, data: {detail: event.message}},
          })
          if (event.event === 'final' && event.data) return event.data
          if ((event.event === 'progress' || event.event === 'tool') && typeof event.message === 'string') {
            onProgress({ type: event.event, message: event.message })
          }
        }
      }
      throw new Error('连接中断，未收到完整回答。')
    } finally {
      await reader.cancel().catch(() => {})
      reader.releaseLock()
    }
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
}
