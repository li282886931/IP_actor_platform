import { useId } from 'react'

export default function QuestionRenderer({ questions, answers, onChange, errors = {}, disabled = false }) {
  const prefix = useId()
  return <div className="survey-questions">{questions.map((q, index) => {
    const inputId = `${prefix}-${q.id}`
    const errorId = `${inputId}-error`
    const descriptionId = `${inputId}-description`
    const common = { disabled, 'aria-invalid': !!errors[q.id], 'aria-describedby': `${descriptionId} ${errors[q.id] ? errorId : ''}`.trim() }
    const value = answers[q.id]
    const ratingMin = q.min_value ?? 1
    const ratingMax = q.max_value ?? 5
    return <fieldset key={q.id} id={`survey-question-${q.id}`} className="survey-question" tabIndex={-1}>
      <legend><span className="survey-question-index">{index + 1}.</span> {q.title} {q.required && <span className="survey-required">必填</span>}</legend>
      <p id={descriptionId} className="survey-muted">{q.description}
        {q.type === 'multiple' && ` ${q.min_select != null ? `至少 ${q.min_select} 项；` : ''}${q.max_select != null ? `最多 ${q.max_select} 项` : '可选择多项'}`}
        {q.type === 'number' && ` ${q.min_value != null ? `最低 ${q.min_value}` : ''} ${q.max_value != null ? `最高 ${q.max_value}` : ''} ${q.unit || ''}`}</p>
      {['single', 'multiple'].includes(q.type) && <div className="survey-options">{(q.options || []).map(o => <label key={o.id} className="survey-option">
        <input {...common} type={q.type === 'single' ? 'radio' : 'checkbox'} name={inputId}
          checked={q.type === 'single' ? value === o.id : (value || []).includes(o.id)}
          onChange={event => onChange(q.id, q.type === 'single' ? o.id
            : event.target.checked ? [...(value || []), o.id] : (value || []).filter(id => id !== o.id))} />
        <span>{o.label}</span>
      </label>)}</div>}
      {q.type === 'short_text' && <input {...common} id={inputId} aria-label={q.title} type="text" maxLength={q.max_length}
        value={value ?? ''} onChange={event => onChange(q.id, event.target.value)} />}
      {q.type === 'long_text' && <textarea {...common} id={inputId} aria-label={q.title} rows={4} maxLength={q.max_length}
        value={value ?? ''} onChange={event => onChange(q.id, event.target.value)} />}
      {q.type === 'number' && <input {...common} id={inputId} aria-label={q.title} type="number" min={q.min_value ?? undefined}
        max={q.max_value ?? undefined} step={q.integer_only ? 1 : 'any'} value={value ?? ''}
        onChange={event => onChange(q.id, event.target.value === '' ? '' : Number(event.target.value))} />}
      {q.type === 'rating' && (ratingMax - ratingMin <= 20 ? <div className="survey-rating">
        {Array.from({ length: Math.max(0, ratingMax - ratingMin + 1) }, (_, i) => ratingMin + i).map(score => <label key={score}>
          <input {...common} type="radio" name={inputId} aria-label={`${score} 分`} checked={value === score} onChange={() => onChange(q.id, score)} />
          <span>{score}</span>
        </label>)}
      </div> : <input {...common} id={inputId} aria-label={q.title} type="number" min={ratingMin} max={ratingMax} step={1}
        value={value ?? ''} onChange={event => onChange(q.id, event.target.value === '' ? '' : Number(event.target.value))} />)}
      {errors[q.id] && <p className="survey-error" id={errorId} role="alert">{errors[q.id]}</p>}
    </fieldset>
  })}</div>
}
