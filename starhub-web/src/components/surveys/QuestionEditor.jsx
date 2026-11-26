import { createQuestion, duplicateQuestion, moveItem, newId, questionTypes } from './surveyModel'

export default function QuestionEditor({ questions, onChange, disabled }) {
  const update = (index, patch) => onChange(questions.map((q, i) => i === index ? { ...q, ...patch } : q))
  const numeric = (index, key, label, q, minimum) => <label>{label}<input type="number" min={minimum}
    value={q[key] ?? ''} onChange={event => update(index, { [key]: event.target.value === '' ? null : Number(event.target.value) })} /></label>
  return <section className="survey-editor" aria-labelledby="survey-editor-title">
    <h2 id="survey-editor-title">题目配置</h2>
    <p className="survey-muted">保存只更新草稿。发布新版本后，旧答卷仍对应原版本；手机号累计次数不重置。</p>
    <fieldset disabled={disabled} className="survey-fieldset">
      {!questions.length && <p className="survey-empty">暂无题目，请选择题型添加。</p>}
      {questions.map((q, index) => <section className="survey-question-editor" key={q.id} aria-label={`题目 ${index + 1}`}>
        <div className="survey-toolbar"><h3>第 {index + 1} 题 · {questionTypes[q.type]}</h3>
          <div className="survey-actions">
            <button type="button" aria-label={`上移题目 ${index + 1}`} disabled={index === 0} onClick={() => onChange(moveItem(questions, index, -1))}>上移</button>
            <button type="button" aria-label={`下移题目 ${index + 1}`} disabled={index === questions.length - 1} onClick={() => onChange(moveItem(questions, index, 1))}>下移</button>
            <button type="button" aria-label={`复制题目 ${index + 1}`} onClick={() => onChange([...questions.slice(0, index + 1), duplicateQuestion(q), ...questions.slice(index + 1)])}>复制</button>
            <button type="button" aria-label={`删除题目 ${index + 1}`} onClick={() => onChange(questions.filter(item => item.id !== q.id))}>删除</button>
          </div>
        </div>
        <div className="survey-grid">
          <label>题目标题 {index + 1}<input value={q.title} onChange={event => update(index, { title: event.target.value })} /></label>
          <label>题目说明 {index + 1}<input value={q.description || ''} onChange={event => update(index, { description: event.target.value })} /></label>
        </div>
        <label className="survey-check"><input type="checkbox" checked={q.required} onChange={event => update(index, { required: event.target.checked })} />必填</label>
        {['single', 'multiple'].includes(q.type) && <div className="survey-option-editor">
          {(q.options || []).map((o, optionIndex) => <div key={o.id} className="survey-option-row">
            <label>选项 {index + 1}.{optionIndex + 1}<input value={o.label} onChange={event => update(index, {
              options: q.options.map(item => item.id === o.id ? { ...item, label: event.target.value } : item),
            })} /></label>
            <button type="button" aria-label={`上移选项 ${index + 1}.${optionIndex + 1}`} disabled={optionIndex === 0}
              onClick={() => update(index, { options: moveItem(q.options, optionIndex, -1) })}>上移</button>
            <button type="button" aria-label={`下移选项 ${index + 1}.${optionIndex + 1}`} disabled={optionIndex === q.options.length - 1}
              onClick={() => update(index, { options: moveItem(q.options, optionIndex, 1) })}>下移</button>
            <button type="button" aria-label={`删除选项 ${index + 1}.${optionIndex + 1}`}
              onClick={() => update(index, { options: q.options.filter(item => item.id !== o.id) })}>删除</button>
          </div>)}
          <button type="button" onClick={() => update(index, { options: [...q.options, { id: newId(), label: '' }] })}>添加选项</button>
        </div>}
        <div className="survey-grid">
          {q.type === 'multiple' && <>{numeric(index, 'min_select', '最少选择数', q, 0)}{numeric(index, 'max_select', '最多选择数', q, 1)}</>}
          {['short_text', 'long_text'].includes(q.type) && numeric(index, 'max_length', '最大文本长度', q, 1)}
          {['number', 'rating'].includes(q.type) && <>{numeric(index, 'min_value', '最小值', q)}{numeric(index, 'max_value', '最大值', q)}</>}
          {q.type === 'number' && <><label>单位<input value={q.unit || ''} onChange={event => update(index, { unit: event.target.value })} /></label>
            <label className="survey-check"><input type="checkbox" checked={q.integer_only} onChange={event => update(index, { integer_only: event.target.checked })} />仅整数</label></>}
        </div>
      </section>)}
      <div className="survey-add-types" aria-label="添加题目">{Object.entries(questionTypes).map(([type, label]) =>
        <button key={type} type="button" onClick={() => onChange([...questions, createQuestion(type)])}>添加{label}题</button>)}</div>
    </fieldset>
  </section>
}
