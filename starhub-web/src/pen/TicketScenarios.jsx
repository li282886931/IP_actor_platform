import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import API from '../api'
import { apiErrorMessage } from '../httpClient'
import { ProjectSteps } from './ProjectOperations'

const situations=[['conservative','压力'],['base','基准'],['optimistic','乐观']]
const columns=[['name','票档'],['price','票价'],['seats','座位'],['gifts','赠票'],...situations]
const blank=()=>({name:'',price:'',seats:'',gifts:'',conservative:'',base:'',optimistic:''})
const display=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2})
const format=n=>n==null?'暂无记录':display.format(n)
const percent=n=>n==null?'暂无记录':format(n*100)+'%'
const initial=()=>({total_cost:'',net_ticket_rate:'',gift_cost_in_budget:'',tickets:[blank()]})

export default function TicketScenarios({ projectId, draft, onSaved, projectSelector }) {
  const [form,setForm]=useState(()=>initial())
  const [result,setResult]=useState(null), [record,setRecord]=useState(null)
  const [busy,setBusy]=useState(false), [error,setError]=useState(''), [loading,setLoading]=useState(Boolean(projectId))
  const [loadAttempt,setLoadAttempt]=useState(0)
  const lock=useRef(false), active=useRef(true)
  const endpoint='/projects/'+projectId+'/ticket-scenarios'
  useEffect(()=>{
    active.current=true
    return ()=>{active.current=false}
  },[])
  useEffect(()=>{
    if(!projectId)return
    const controller=new AbortController()
    setLoading(true);setError('')
    API.get(endpoint,{signal:controller.signal}).then(({data:{data}})=>{
      if(controller.signal.aborted||!data)return
      const {inputs,result}=data.payload
      setForm({...inputs,net_ticket_rate:inputs.net_ticket_rate*100,gift_cost_in_budget:String(inputs.gift_cost_in_budget),
        tickets:inputs.tickets.map(({sales,...tier})=>({...tier,...sales}))})
      setResult(result);setRecord(data.id)
    }).catch(error=>{if(!controller.signal.aborted)setError(apiErrorMessage(error,'加载失败，请重试'))})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
    return ()=>controller.abort()
  },[endpoint,loadAttempt,projectId])
  function edit(value){setForm(value);setResult(null);setRecord(null);setError('')}
  async function calculate(persist){
    if(!projectId||lock.current)return
    lock.current=true;setBusy(true);setError('')
    try{
      for(const key of ['total_cost','net_ticket_rate','gift_cost_in_budget']){
        if(form[key]==='')throw Error('请填写项目总成本、净票房率，并确认赠票是否计入预算。')
      }
      const tickets=form.tickets.map((tier,index)=>{
        if(columns.some(([key])=>String(tier[key]??'').trim()===''))throw Error('请填写第 '+(index+1)+' 个票档的全部参数；没有赠票请填 0。')
        const {name,price,seats,gifts}=tier
        const sales=Object.fromEntries(situations.map(([key])=>[key,Number(tier[key])]))
        if([seats,gifts,...Object.values(sales)].some(value=>!Number.isSafeInteger(Number(value))||Number(value)<0))throw Error('座位、赠票和销量须为非负整数。')
        if(Number(gifts)>Number(seats)||Object.values(sales).some(value=>value>Number(seats)-Number(gifts)))throw Error('销量不得超过扣除赠票后的可售座位。')
        if(sales.conservative>sales.base||sales.base>sales.optimistic)throw Error('三个情景的销量须按压力、基准、乐观递增或持平。')
        if(!Number.isFinite(Number(price))||Number(price)<0)throw Error('票价不得为负数。')
        return {name,price:Number(price),seats:Number(seats),gifts:Number(gifts),sales}
      })
      if(!Number.isFinite(Number(form.total_cost))||Number(form.total_cost)<0||!(Number(form.net_ticket_rate)>0&&Number(form.net_ticket_rate)<=100))throw Error('净票房率须大于 0 且不超过 100%，总成本不得为负数。')
      const body={request_key:crypto.randomUUID(),tickets,total_cost:Number(form.total_cost),net_ticket_rate:Number(form.net_ticket_rate)/100,
        gift_cost_in_budget:form.gift_cost_in_budget==='true'}
      const {data:{data}}=await API.post(endpoint+(persist?'?persist=true':''),body)
      if(!active.current)return
      setResult(persist?data.payload.result:data.result)
      setRecord(persist?data.id:null)
      if(persist)onSaved?.()
    }catch(error){if(active.current)setError(apiErrorMessage(error,'测算失败，请重试。'))}
    finally{lock.current=false;if(active.current)setBusy(false)}
  }
  const disabled=!projectId||busy||loading
  return <>
    <div className="pen-ticket-actions">
      {projectSelector}
      <button className="button button-primary" type="button" disabled={disabled||!result||Boolean(record)} onClick={()=>calculate(true)}>保存测算版本</button>
    </div>
    <ProjectSteps current={1}/>
    <div className="pen-ticket-grid">
      <section className="pen-glass">
        <h3>分档票价与销量</h3><p className="pen-muted">{projectId?'票价以元、销量以张计。压力、基准和乐观销量请按项目实际依据填写。':'请先选择有权限的项目。'}</p>
        {loading&&<p role="status">正在加载已保存测算…</p>}
        <form onSubmit={e=>{e.preventDefault();calculate(false)}}>
          <fieldset disabled={disabled}>
            <div className="pen-table-scroll"><table className="pen-tier-table"><thead><tr>{columns.map(([key,label])=><th key={key} scope="col">{label}</th>)}<th scope="col">操作</th></tr></thead>
              <tbody>{form.tickets.map((tier,index)=><tr key={index}>{columns.map(([key,label])=><td key={key}>
                <input aria-label={label+' '+(index+1)} type={key==='name'?'text':'number'} min={0} step={key==='price'?'0.01':'1'}
                  maxLength={key==='name'?1000:undefined} required value={tier[key]} onChange={e=>edit({...form,tickets:form.tickets.map((row,i)=>i===index?{...row,[key]:e.target.value}:row)})}/>
              </td>)}<td><button type="button" className="button button-secondary" disabled={form.tickets.length===1} aria-label={'删除票档 '+(index+1)}
                onClick={()=>edit({...form,tickets:form.tickets.filter((_,i)=>i!==index)})}>删除</button></td></tr>)}</tbody></table></div>
            <button type="button" className="button button-secondary" disabled={form.tickets.length===30} onClick={()=>edit({...form,tickets:[...form.tickets,blank()]})}>添加票档</button>
            <div className="pen-operation-filters">
              <label>项目总成本（元）<input required type="number" min="0" step="0.01" value={form.total_cost} onChange={e=>edit({...form,total_cost:e.target.value})}/></label>
              <label>净票房率（%）<input required type="number" min="0.01" max="100" step="any" value={form.net_ticket_rate} onChange={e=>edit({...form,net_ticket_rate:e.target.value})}/></label>
              <label>赠票是否已计入预算<select required value={form.gift_cost_in_budget} onChange={e=>edit({...form,gift_cost_in_budget:e.target.value})}><option value="">请选择</option><option value="true">已计入</option><option value="false">未计入</option></select></label>
            </div>
            {draft?.expected_attendance!=null&&<p className="pen-muted">语音或资料回填的意向人数：{draft.expected_attendance} 人。请核对后分配到票档。</p>}
            {draft?.avg_ticket_price!=null&&<p className="pen-muted">意向平均票价：{draft.avg_ticket_price} 元。各档票价仍需确认。</p>}
            <div className="pen-actionbar"><button className="button button-primary" type="submit">{busy?'处理中…':'重新计算'}</button></div>
          </fieldset>
        </form>
        {error&&<div role="alert" className="pen-error">{error} <button className="button button-secondary" onClick={()=>setLoadAttempt(n=>n+1)}>读取已保存版本</button></div>}
      </section>
      <section className="pen-glass pen-ticket-results" aria-label="盈亏与保本">
        <h3>盈亏与保本</h3>
        {result ? <><p>计入成本：{format(result.adjusted_cost)} 元</p><strong className="pen-ticket-break">{percent(result.pure_breakeven)}</strong><p className="pen-muted">保本上座率 · 按维持票档比例估算</p>
          {situations.map(([key,label])=>{const row=result.scenarios.find(s=>s.key===key);return row&&<div key={key} className="pen-ticket-result">
            <strong>{label}</strong><strong className={row.profit<0?'pen-loss':'pen-profit'}>{format(row.profit)} 元</strong>
            <small>销量 {format(row.sold)} 张 · 净票房 {format(row.net)} 元</small></div>})}</> :
          <><p className="pen-muted">填写全部参数后计算保本上座率。</p>
            {situations.map(([key,label])=><div key={key} className="pen-ticket-result"><strong>{label}</strong><span className="pen-muted">待测算</span></div>)}</>}
      </section>
    </div>
    <section className="pen-glass pen-ticket-version"><h3>当前参数与版本</h3><p className="pen-muted">{record?'已保存测算记录 #'+record+' · 待核验':'测算为项目假设，待核验；预览不会写入项目。'}</p>
      {result?.formula&&<p>{result.formula}</p>}
      {projectId>0 && <Link className="button button-secondary" to="/workbench/B12">来源与凭证</Link>}
    </section>
  </>
}
