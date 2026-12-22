import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { createSurveyPhoneChallenge, getPublicSurvey, getSurveyReceipt, identifySurveyPhone, submitSurvey, verifySurveyPhone } from '../surveyApi'
import QuestionRenderer from '../components/surveys/QuestionRenderer'
import { errorMessage, formatTime, migrateAnswers, newId, responseData, validateAnswers } from '../components/surveys/surveyModel'
import '../survey.css'

const stateMessages = {
  not_started: '问卷尚未开始，请在收集时间内填写。',
  paused: '问卷已暂停收集，请稍后重试。',
  closed: '问卷已结束，不再接收新的答卷。',
  archived: '问卷已归档，停止公开填写。',
  unavailable: '当前问卷未开放填写，请联系收集方。',
}
export default function PublicSurvey() {
  const { token } = useParams()
  const [survey, setSurvey] = useState(null)
  const [answers, setAnswers] = useState({})
  const [errors, setErrors] = useState({})
  const [phone, setPhone] = useState('')
  const [consent, setConsent] = useState(false)
  const [identity, setIdentity] = useState(null)
  const [challenge, setChallenge] = useState(null)
  const [code, setCode] = useState('')
  const [clock, setClock] = useState(Date.now())
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState(null)
  const [receipt, setReceipt] = useState(null)
  const readSequence = useRef(0)
  const identityEpoch = useRef(0)
  const operationLock = useRef(false)
  const currentSurvey = useRef(null)
  const mounted = useRef(true)
  const load = useCallback(async () => {
    const request = ++readSequence.current
    setLoading(true)
    setError('')
    try {
      const data = responseData(await getPublicSurvey(token))
      if (request !== readSequence.current || !mounted.current) return
      if (!Array.isArray(data.questions) || (data.collection_state === 'open' && !data.version)) throw new Error('问卷内容加载不完整，请重试。')
      const previous = currentSurvey.current
      setAnswers(current => previous ? migrateAnswers(previous.questions, data.questions, current) : current)
      if (previous && previous.version !== data.version) setNotice('问卷版本已更新，已保留兼容答案，请重新检查题目。')
      currentSurvey.current = data
      setSurvey(data)
      setErrors({})
    } catch (err) { if (request === readSequence.current && mounted.current) setError(errorMessage(err, '无法读取问卷，请重试。')) }
    finally { if (request === readSequence.current && mounted.current) setLoading(false) }
  }, [token])
  useEffect(() => {
    mounted.current = true
    currentSurvey.current = null
    identityEpoch.current += 1
    setSurvey(null)
    setAnswers({})
    setPhone('')
    setConsent(false)
    setIdentity(null)
    setChallenge(null)
    setCode('')
    setPending(null)
    setReceipt(null)
    setSubmitting(false)
    setNotice('')
    load()
    return () => { mounted.current = false; readSequence.current += 1; identityEpoch.current += 1 }
  }, [load])
  useEffect(() => {
    if (!challenge) return
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [challenge])
  const open = survey?.collection_state === 'open'
  const frozen = !!pending || busy
  const retryAfter = challenge ? Math.max(0, Math.ceil((challenge.retryAt - clock) / 1000)) : 0
  const expired = challenge && clock >= challenge.expiresAt
  const resetIdentity = () => {
    identityEpoch.current += 1
    setIdentity(null)
    setChallenge(null)
    setCode('')
    setError('')
    setNotice('')
  }
  const phoneAction = async action => {
    if (operationLock.current || !open || pending) return
    if (!consent) { setError('请阅读并同意手机号用途说明。'); return }
    if (!/^(?:\+86)?1[3-9]\d{9}$/.test(phone.trim())) { setError('请填写有效的中国大陆手机号，可使用 +86 前缀。'); return }
    operationLock.current = true
    setBusy(true)
    setError('')
    const epoch = identityEpoch.current
    try {
      let data
      if (action === 'identify') data = responseData(await identifySurveyPhone(token, { phone: phone.trim(), consent: true }))
      else if (action === 'send') {
        data = responseData(await createSurveyPhoneChallenge(token, { phone: phone.trim(), consent: true }))
        if (epoch === identityEpoch.current && mounted.current) {
          const now = Date.now()
          setClock(now)
          setChallenge({ ...data, retryAt: now + data.retry_after * 1000, expiresAt: now + data.expires_in * 1000 })
          setCode('')
          setNotice('验证码已发送，请在有效期内验证。')
        }
        return
      } else data = responseData(await verifySurveyPhone(token, { challenge_id: challenge.challenge_id, code: code.trim() }))
      if (epoch === identityEpoch.current && mounted.current) {
        setIdentity(data)
        setChallenge(null)
        setCode('')
        setNotice('')
      }
    } catch (err) { if (epoch === identityEpoch.current && mounted.current) setError(errorMessage(err, '手机号验证未完成，请重试。')) }
    finally { operationLock.current = false; if (mounted.current) setBusy(false) }
  }
  const submit = async () => {
    if (operationLock.current) return
    let payload = pending
    if (!payload) {
      if (!identity || !consent || !open) return
      const invalid = validateAnswers(survey.questions, answers)
      setErrors(invalid)
      if (Object.keys(invalid).length) {
        const element = document.getElementById(`survey-question-${Object.keys(invalid)[0]}`)
        element?.focus()
        element?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
        setError('请检查标记的题目，其他答案已保留。')
        return
      }
      const cleanAnswers = Object.fromEntries(Object.entries(answers).filter(([, a]) => a !== '' && a != null && (!Array.isArray(a) || a.length)))
      payload = { version: survey.version, identity_token: identity.identity_token, submission_key: newId(), answers: cleanAnswers }
    }
    operationLock.current = true
    setBusy(true)
    setSubmitting(true)
    setError('')
    const epoch = identityEpoch.current
    try {
      const result = responseData(await submitSurvey(token, payload))
      if (epoch !== identityEpoch.current || !mounted.current) return
      setReceipt(result)
      setPending(null)
      setIdentity(current => current ? { ...current, remaining: result.remaining } : null)
    } catch (err) {
      if (epoch !== identityEpoch.current || !mounted.current) return
      if (!err.response || err.response.status >= 500) {
        setPending(payload)
        setError('网络请求未确认结果。请确认提交结果，将使用同一提交标识与相同内容重试，不会重复计次。')
      } else {
        setPending(null)
        setError(errorMessage(err, '提交未完成，答案已保留，请检查后重试。'))
        if ([401, 403].includes(err.response.status)) { setIdentity(null); identityEpoch.current += 1 }
      }
    } finally {
      operationLock.current = false
      if (mounted.current) { setBusy(false); setSubmitting(false) }
    }
  }
  const confirmReceipt = async () => {
    if (operationLock.current) return
    operationLock.current = true
    setBusy(true)
    setError('')
    const epoch = identityEpoch.current
    try {
      const result = responseData(await getSurveyReceipt(token, { receipt_token: receipt.receipt_token }))
      if (mounted.current && epoch === identityEpoch.current) { setReceipt(result); setNotice('回执已确认。') }
    } catch (err) { if (mounted.current && epoch === identityEpoch.current) setError(errorMessage(err, '回执暂时无法确认，请重试。')) }
    finally { operationLock.current = false; if (mounted.current) setBusy(false) }
  }
  return <main className="survey-public">
    <div className="survey-public-content">
      {loading && <p className="survey-empty" role="status">正在读取问卷…</p>}
      {error && <p className="survey-error" role="alert">{error}</p>}
      {notice && <p className="survey-notice" role="status">{notice}</p>}
      {!receipt && <button className="survey-reload" type="button" disabled={loading || busy || !!pending} onClick={load}>重新加载问卷</button>}
      {survey && <>
        <header className="survey-public-header"><h1>{survey.title}</h1>
          <p className="survey-copy">{survey.description}</p>
          <p className="survey-muted">收集方：{survey.collector_name}
            {survey.version && <> · <span>版本 {survey.version}</span> · 每手机号累计 {survey.phone_limit} 次</>}</p>
          {(survey.start_at || survey.end_at) && <p className="survey-muted">收集时间（北京时间）：{formatTime(survey.start_at)} 至 {formatTime(survey.end_at)}</p>}
        </header>
        {receipt ? <section className="survey-receipt" aria-label="提交回执">
          <h2>提交成功</h2><p className="survey-copy">{receipt.end_message}</p>
          <dl><div><dt>回执编号</dt><dd>{receipt.receipt_id}</dd></div>
            <div><dt>剩余次数</dt><dd>{receipt.remaining} 次</dd></div>
            <div><dt>提交时间（北京时间）</dt><dd>{formatTime(receipt.submitted_at)}</dd></div></dl>
          <div className="survey-actions"><button disabled={busy} type="button" onClick={confirmReceipt}>确认回执</button>
            {receipt.remaining > 0 && <button disabled={busy} type="button" onClick={() => {
              setReceipt(null); setAnswers({}); setErrors({}); setNotice(''); load()
            }}>填写新的答卷</button>}</div>
        </section> : <>
          {!open && <p className="survey-state-message" role="status">{stateMessages[survey.collection_state] || stateMessages.unavailable}</p>}
          {survey.collection_state !== 'archived' && survey.collection_state !== 'unavailable' && <QuestionRenderer questions={survey.questions}
            answers={answers} errors={errors} disabled={frozen || !open}
            onChange={(id, answer) => { setAnswers(current => ({ ...current, [id]: answer })); setErrors(current => ({ ...current, [id]: '' })) }} />}
          {!['archived', 'unavailable'].includes(survey.collection_state) && <section className="survey-identity" aria-labelledby="survey-identity-title">
            <h2 id="survey-identity-title">手机号与用途确认</h2>
            <p className="survey-copy">{survey.privacy_notice}</p>
            {survey.phone_mode === 'self' && <p className="survey-muted">自行填写手机号无法确认号码归属，答卷将标记为“手机号未验证”。</p>}
            <label>手机号<input type="tel" autoComplete="tel" value={phone} disabled={submitting || !!pending || !open}
              onChange={event => { setPhone(event.target.value); resetIdentity() }} placeholder="中国大陆手机号" /></label>
            <label className="survey-check"><input type="checkbox" checked={consent} disabled={submitting || !!pending || !open}
              onChange={event => { setConsent(event.target.checked); resetIdentity() }} />我已阅读并同意手机号用途说明</label>
            {identity ? <p className="survey-notice">{identity.masked_phone} · {survey.phone_mode === 'sms' ? '短信已验证' : '手机号未验证'}
              · 剩余 {identity.remaining} 次</p> : survey.phone_mode === 'self' ?
              <button type="button" disabled={busy || !consent || !open || !!pending} onClick={() => phoneAction('identify')}>确认手机号</button>
              : <div>
                {!survey.sms_configured && <p className="survey-error">短信验证尚未配置，请联系问卷收集方；当前答案已保留。</p>}
                <button type="button" disabled={busy || !consent || !open || !!pending || !survey.sms_configured || retryAfter > 0}
                  onClick={() => phoneAction('send')}>{retryAfter > 0 ? `${retryAfter} 秒后重发` : '发送验证码'}</button>
                {challenge && <div className="survey-sms-fields"><label>短信验证码<input inputMode="numeric" autoComplete="one-time-code"
                  value={code} disabled={busy || expired || !!pending} maxLength={6} onChange={event => setCode(event.target.value)} /></label>
                  <button type="button" disabled={busy || expired || !code.trim() || !!pending} onClick={() => phoneAction('verify')}>验证手机号</button>
                  {expired && <p className="survey-muted">验证码已过期，请重新发送。</p>}
                </div>}
              </div>}
          </section>}
          <footer className="survey-submitbar">
            <p className="survey-muted">{pending ? '结果尚未确认，已锁定本次填写内容。请重试确认，不要重复发起新的答卷。'
              : identity?.remaining === 0 ? '该手机号已达到本问卷提交上限。' : '只有成功保存答卷才计次；提交后不支持修改。'}</p>
            <button className="survey-primary" type="button" disabled={busy || (!pending && (!open || !identity || !consent || identity.remaining <= 0))}
              onClick={submit}>{pending ? '确认提交结果' : '提交答卷'}</button>
          </footer>
        </>}
      </>}
    </div>
  </main>
}
