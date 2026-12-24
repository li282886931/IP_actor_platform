import { useId, useRef, useState } from 'react'

const weeks = ['一', '二', '三', '四', '五', '六', '日']
const dateKey = (year, month, day) => [year, month + 1, day].map(n => String(n).padStart(2, '0')).join('-')

export default function DateRangeFilter({ start = '', end = '', onChange }) {
  const id = useId(), trigger = useRef(null)
  const [month, setMonth] = useState(null)
  const [anchor, setAnchor] = useState('')
  const open = month !== null
  const close = () => { setMonth(null); setAnchor('') }
  function toggle() {
    if (open) { close(); return }
    const date = start ? new Date(start + 'T00:00:00') : new Date()
    setMonth(new Date(date.getFullYear(), date.getMonth(), 1))
  }
  function select(value) {
    if (!anchor) { setAnchor(value); return }
    const [from, to] = [anchor, value].sort()
    onChange(from, to)
    close()
    trigger.current?.focus()
  }
  const year = month?.getFullYear(), offset = month?.getMonth()
  const blanks = open ? (month.getDay() + 6) % 7 : 0
  const length = open ? new Date(year, offset + 1, 0).getDate() : 0
  return <div className="brand-candidate-field brand-range"
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close() }}
    onKeyDown={e => { if (open && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); trigger.current?.focus() } }}>
    <span id={id+'-label'}>演出档期</span>
    <button className="brand-range-trigger" type="button" ref={trigger} aria-labelledby={id+'-label '+id+'-value'} aria-expanded={open} aria-controls={open ? id : undefined} onClick={toggle}>
      <span id={id+'-value'}>{start && end ? start + ' 至 ' + end : '选择起止日期'}</span>
      <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M8 3v4m8-4v4M4 10h16"/></svg>
    </button>
    {open && <div className="brand-range-popup" id={id} role="group" aria-label="选择演出档期">
      <div className="brand-range-heading">
        <button type="button" aria-label="上个月" onClick={() => setMonth(new Date(year, offset - 1, 1))}>‹</button>
        <strong aria-live="polite">{year} 年 {offset+1} 月</strong>
        <button type="button" aria-label="下个月" onClick={() => setMonth(new Date(year, offset + 1, 1))}>›</button>
      </div>
      <p role="status">{anchor ? '已选 ' + anchor + '，请选择另一端日期' : '请选择起始日期'}</p>
      <div className="brand-range-days">
        {weeks.map(day => <span key={day} aria-hidden="true">{day}</span>)}
        {Array.from({length:blanks},(_, i)=><span key={'blank'+i} aria-hidden="true"/>)}
        {Array.from({length},(_, index)=>{
          const day=index+1, value=dateKey(year,offset,day)
          const edge=anchor ? value===anchor : value===start || value===end
          return <button key={value} type="button" aria-label={value} aria-pressed={edge}
            className={edge ? 'range-edge' : !anchor && value>start && value<end ? 'range-middle' : undefined}
            onClick={()=>select(value)}>{day}</button>
        })}
      </div>
      {(start || end) && <button className="brand-range-clear" type="button" onClick={()=>{onChange('','');close();trigger.current?.focus()}}>清除档期</button>}
    </div>}
  </div>
}
