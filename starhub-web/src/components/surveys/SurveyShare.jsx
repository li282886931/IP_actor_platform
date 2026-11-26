import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'

export default function SurveyShare({ survey, baseUrl }) {
  const canvas = useRef(null)
  const [ready, setReady] = useState(false)
  const [message, setMessage] = useState('')
  let url = ''
  try {
    if (survey.published_version && survey.public_path) {
      const base = (baseUrl || window.location.origin).replace(/\/+$/, '')
      const candidate = new URL(`${base}/${survey.public_path.replace(/^\/+/, '')}`)
      if (['http:', 'https:'].includes(candidate.protocol)) url = candidate.href
    }
  } catch { /* Invalid deployment configuration is shown below. */ }
  useEffect(() => {
    let active = true
    setReady(false)
    setMessage('')
    if (url && canvas.current) QRCode.toCanvas(canvas.current, url, {
      width: 240, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#ffffff' },
    }).then(() => { if (active) setReady(true) }).catch(() => { if (active) setMessage('二维码生成失败，请重新打开分享区域。') })
    return () => { active = false }
  }, [url])
  return <section className="survey-share" aria-label="问卷分享">
    <h2>公开链接与二维码</h2>
    {!url ? <p className="survey-muted">{survey.published_version ? '公开地址配置无效，请联系管理员。' : '发布后生成专属公开链接与二维码。'}</p>
      : <div className="survey-share-grid"><div>
        <label>公开地址<input readOnly value={url} onFocus={event => event.target.select()} /></label>
        <p className="survey-muted">仅分享公开问卷地址，不包含管理凭据。复制为新问卷后使用新链接与独立次数范围。</p>
        <div className="survey-actions">
          <button type="button" onClick={async () => {
            try { await navigator.clipboard.writeText(url); setMessage('链接已复制。') }
            catch { setMessage('无法自动复制，请选中公开地址后复制。') }
          }}>复制链接</button>
          <a href={url} target="_blank" rel="noopener noreferrer">打开公开页面</a>
          <button type="button" disabled={!ready} onClick={() => {
            try {
              const link = document.createElement('a')
              link.download = `survey-${survey.id || 'qr'}.png`
              link.href = canvas.current.toDataURL('image/png')
              link.click()
            } catch { setMessage('二维码下载失败，请重试。') }
          }}>下载二维码</button>
        </div>
      </div><canvas ref={canvas} aria-label="公开问卷二维码" role="img" /></div>}
    {message && <p role="status" className="survey-muted">{message}</p>}
  </section>
}
