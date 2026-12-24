import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ProjectSteps } from './ProjectOperations'
import { projectTypes } from './ProjectIntake'

const steps = [
  ['选择项目类型与城市', '先确定工作对象'],
  ['选艺人、场馆和预算范围', '优先读取项目已授权资料'],
  ['确认资料后看三策', '确认来源与权限再操作'],
]
const sections = [
  ['场馆容量与报价', ['场馆与城市']],
  ['艺人档期与来源', ['艺人与阵容']],
  ['票档与成本', ['票务与需求', '成本与资金']],
]

export default function ProjectGuide({ projects, projectId, onChoose, sources = [], loading, error, guideKey }) {
  const [expanded, setExpanded] = useState(() => localStorage.getItem(guideKey) !== 'collapsed')
  const [type, setType] = useState(() => projects.find(p => p.id === projectId)?.type || '')
  const available = type ? projects.filter(p => p.type === type) : projects
  const selected = available.find(p => p.id === projectId)

  return <>
    <ProjectSteps />
    <details className="pen-glass pen-guide-steps" open={expanded} onToggle={e => {
      setExpanded(e.currentTarget.open)
      localStorage.setItem(guideKey, e.currentTarget.open ? 'expanded' : 'collapsed')
    }}>
      <summary>三步操作指引</summary>
      <ol>{steps.map(([title, hint], index) => <li key={title}><span aria-hidden="true">{index + 1}</span><div><strong>{title}</strong><small>{hint}</small></div></li>)}</ol>
    </details>
    <div className="pen-guide-grid">
      <section className="pen-glass">
        <h3>本次想处理什么？</h3>
        <div className="pen-guide-types" role="group" aria-label="项目类型">
          {Object.entries(projectTypes).map(([key, label]) => <button type="button" className="button button-secondary" key={key}
            aria-pressed={type === key} onClick={() => { setType(type === key ? '' : key); if (type !== key && selected?.type !== key) onChoose(0) }}>{label}</button>)}
        </div>
        <label className="pen-guide-select">当前项目<select value={selected?.id || ''} onChange={e => onChoose(e.target.value)}>
          <option value="">请选择项目</option>{available.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
      </section>
      <section className="pen-glass pen-guide-results">
        <h3>结果与来源</h3>
        {loading && <p role="status">正在加载资料…</p>}
        {sections.map(([title, topics]) => {
          const matches = sources.filter(source => topics.some(topic => source.topic_record_counts?.[topic] > 0))
          return <div key={title}>
            <h4>{title}</h4>
            <p>{!selected ? '选择当前项目后读取已授权资料。' : loading || error ? '尚未取得可展示的资料。' :
              matches.length ? matches.map(source => source.source_name).join('、') + ' · 请核对实际凭证' : '暂无对应的授权来源。'}</p>
          </div>
        })}
      </section>
    </div>
    <div className="pen-guide-footer">
      <p>下一步：核对落地条件与缺项；来源摘要不会自动写入业务参数。</p>
      <Link className="button button-secondary" to="/workbench/B12">核对来源与回填</Link>
      <Link className="button button-primary" to="/workbench/B27">查看落地条件</Link>
    </div>
  </>
}
