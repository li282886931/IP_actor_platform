import { useState } from 'react'
import { Link } from 'react-router-dom'
import { cleanText } from '../../../ip_actor_uniapp_x/services/domain'
import { ProjectSteps } from './ProjectOperations'
import { projectTypes } from './ProjectIntake'

function sourceLink(value) {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

const fieldLabels = {expected_attendance:'预计人数',venue_capacity:'场馆容量',avg_ticket_price:'平均票价',artist_fee:'艺人费用',venue_cost:'场馆费用',marketing_cost:'宣发费用',production_cost:'制作费用',available_funds:'已落实资金'}

export function ProjectSourceReview({ project, projectSelector, result, loading, error, onRead, onAdopt }) {
  const sources = result?.sources || []
  const candidates = result?.project_id === project?.id ? result?.draft_candidates || [] : []
  const [selected, setSelected] = useState({})
  const [message, setMessage] = useState('')
  function adopt() {
    const rows = candidates.filter(row => selected[row.record_id])
    if (new Set(rows.map(row=>row.field)).size !== rows.length) {setMessage('同一字段请选择一条资料。');return}
    if (!rows.length) return
    onAdopt?.(rows)
    setMessage('已回填本项目草稿，请在新建项目页复核后保存；待核验状态保留。')
  }
  return <>
    <ProjectSteps current={0}/>
    <div className="pen-source-grid pen-source-review">
      <section className="pen-glass">
        <h3>当前选择</h3>
        <div className="pen-guide-select">{projectSelector}</div>
        <dl className="pen-source-facts">{[
          ['项目类型', projectTypes[project?.type]], ['城市', project?.city], ['场馆', project?.venue],
          ['艺人', project?.artist_name], ['档期', project?.schedule],
        ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '待确认'}</dd></div>)}</dl>
      </section>
      <section className="pen-glass">
        <h3>系统读取的资料</h3>
        <p className="pen-muted">项目级授权来源；未经核验的记录不能直接用作正式报价、票档或实绩。</p>
        {!loading && !error && candidates.length > 0 && <fieldset className="pen-adoption"><legend>逐项确认回填</legend>
          {candidates.map(row=><label key={row.record_id}><input type="checkbox" checked={Boolean(selected[row.record_id])}
            onChange={e=>setSelected({...selected,[row.record_id]:e.target.checked})}/>
            <span>{fieldLabels[row.field]}：{row.value} {row.unit}<small>{row.source_name} · {row.status==='verified'?'已核验':'待核验'} · {row.published_at || row.captured_at || '日期待确认'}</small></span>
          </label>)}
          <button type="button" className="button button-primary" disabled={!candidates.some(row=>selected[row.record_id])} onClick={adopt}>确认回填草稿</button>
          <Link className="button button-secondary" to="/workbench/B02">复核项目草稿</Link>
          {message && <p role="status">{message}</p>}
        </fieldset>}
        {loading ? <p role="status">正在加载资料…</p> : error ? null : !sources.length ?
          <p>{project ? '暂无记录' : '请先选择有权限的项目。'}</p> :
          <div className="pen-source-list">{sources.map(source => <details key={source.source_id}>
            <summary><strong>{source.source_name}</strong><span>已核验 {source.verified_count} · 待核验 {source.pending_count}</span></summary>
            {(source.excerpts || []).map(excerpt => {
              const url = sourceLink(excerpt.source_uri)
              return <article key={excerpt.record_id}>
                <h4>{excerpt.metric || '来源记录'}</h4>
                <p>{cleanText(excerpt.content)}{excerpt.truncated ? '（摘要已截断）' : ''}</p>
                <small>{excerpt.published_at || excerpt.captured_at || '日期待确认'} · {excerpt.status === 'verified' && excerpt.asset_status === 'verified' ? '已核验' : '待核验'}</small>
                {url && <> · <a href={url} target="_blank" rel="noreferrer">查看来源记录</a></>}
              </article>
            })}
            {source.omitted_excerpt_count > 0 && <small>另有 {source.omitted_excerpt_count} 条未展示，计入来源汇总。</small>}
          </details>)}</div>}
        <div className="pen-guide-footer">
          {project && <Link className="button button-secondary" to="/workbench/B40">查看项目报告</Link>}
          <Link className="button button-secondary" to="/workbench/B13">决定下一步</Link>
          <button className="button button-primary" disabled={!project} onClick={onRead}>用数据助手核对回填</button>
        </div>
      </section>
    </div>
  </>
}

const conditions = [
  ['城市与场馆', '城市明确；核对场馆地址、核定容量、报价及档期。', p => [p.city, p.venue]],
  ['预算与资金', '核对成本分项、到账和付款节点。'],
  ['阵容与档期', '核对艺人报价、演出、彩排和进撤场时间。', p => [p.artist_name, p.schedule]],
  ['票档与票务', '核对逐档票价、可售张数、赠票、渠道费用和退改规则。', null, 'B03'],
  ['制作与技术', '核对舞台灯光、音响、供电、搭建及承重要求。'],
  ['执行与履约', '核对人员分工、交通、住宿与履约安排。'],
  ['版权、报批与安全', '按场核对报批、安全材料、版权凭证和有效期。', null, 'B28'],
]

export function ProjectConditions({ project, projectSelector }) {
  return <>
    <ProjectSteps current={0}/>
    <section className="pen-glass pen-conditions">
      <div className="panel-heading"><h3>条件清单</h3><div className="pen-guide-select">{projectSelector}</div></div>
      <div className="pen-table-scroll"><table className="pen-condition-table">
        <thead><tr><th scope="col">条件 / 判断要求</th><th scope="col">状态</th><th scope="col">实际值与凭证</th></tr></thead>
        <tbody>{conditions.map(([label, hint, read, target]) => {
          const registered = project && read?.(project).filter(Boolean).join(' · ')
          return <tr key={label}><th scope="row">{label}<small>{hint}</small></th>
            <td>{registered ? '已登记 · 待核对' : '待确认'}</td>
            <td>{registered || '暂无核验结果'}{target && <Link to={'/workbench/'+target}>{target === 'B03' ? '核对票档测算' : '查看报批与安全'}</Link>}</td></tr>
        })}</tbody>
      </table></div>
      <div className="pen-guide-footer">
        {project && <Link className="button button-secondary" to={'/projects/'+project.id}>查看项目与凭证</Link>}
        <Link className="button button-primary" to="/workbench/B29">查看缺项与待办</Link>
      </div>
    </section>
  </>
}
