import {request, session} from './request.js'
import {runtime} from './platform.js'

export const investorNames = {I01:'资方工作台',I02:'项目尽调与回报',I03:'投资意见草稿',I04:'投资意见已发送',I07:'投资回报与现金流测算',I07a:'现金流凭证录入',I08:'投资评估指引与结果',I09:'独立尽调与票务回执核对',I09D:'尽调数据助手',I10:'资金监管与分账回执',I11:'退出与止损预案审批'}
export function investorScope(platform=runtime){
  const {user,tenant,token}=session(platform)
  return token && tenant?.id && user?.group_code==='Investor'?'ruiyin:mobile-investor:'+user.id+':'+tenant.id:''
}
export function investorContext(data,collab,preferred){
  const projects=data.projects || [], project=projects.find(p=>p.id===Number(preferred)) || projects[0]
  const id=project?.id, cp=(collab.projects||[]).find(p=>p.id===id)
  const records=(data.records||[]).filter(r=>id && r.project_id===id && r.kind==='investment').sort((a,b)=>b.id-a.id)
  const latest=records[0], flows=latest?.payload?.cashflows||[], versions=cp?.versions||[]
  const receipts=(collab.items||[]).filter(i=>id && i.project_id===id && i.kind==='investment' && i.status!=='draft')
  const incoming=flows.reduce((n,x)=>n+Math.max(x.amount,0),0),outgoing=flows.reduce((n,x)=>n-Math.min(x.amount,0),0)
  return {projects,project,latest,flows,versions,receipts,finance:Array.isArray(cp?.versions),
    version:versions.find(v=>v.id===cp?.current_version_id),evidence:project?.evidences||[],
    recipients:(collab.members||[]).filter(m=>m.group_code==='Organizer'),members:collab.members||[],
    pending:projects.reduce((n,p)=>n+(p.evidences||[]).filter(e=>e.status!=='verified').length,0),
    irr:latest?.result?.irr,roi:incoming && outgoing?(incoming-outgoing)/outgoing:null}
}
export function investorService(platform=runtime){
  const scope=investorScope(platform)
  function check(){if(!scope || investorScope(platform)!==scope)throw new Error('缺少资方权限或账号已切换，请重新登录。')}
  function key(id,code){check();return scope+':'+Number(id||0)+':'+code}
  function read(id,code){return platform.getStorageSync(key(id,code))||{}}
  function store(id,code,value){platform.setStorageSync(key(id,code),value)}
  function attempt(id,code,body){
    const k=code+'-attempt',signature=JSON.stringify(body),old=read(id,k)
    if(old.signature===signature)return old.rid
    const rid='iv-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)
    store(id,k,{rid,signature});return rid
  }
  function clear(id,code){for(const suffix of ['', '-attempt'])platform.removeStorageSync(key(id,code+suffix))}
  const post=(p,body)=>{check();return request(p,'POST',body,platform)}
  function authorized(ctx){check();if(!ctx.project || !ctx.finance)throw new Error('缺少当前项目财务与版本权限。');return ctx.project.id}
  return {read,store,async load(){check();const [data,collab]=await Promise.all(['/decision/workspace','/collaboration'].map(p=>request(p,'GET',undefined,platform)));check();return {data,collab}},
    async opinion(ctx,d){
      const id=authorized(ctx), versionId=Number(d.version||ctx.version?.id), recipientId=Number(d.recipient)
      if(!d.conditions?.trim() || !ctx.versions.some(v=>v.id===versionId) || !ctx.recipients.some(m=>m.id===recipientId))throw new Error('请补齐投资条件、主办方处理人和引用版本。')
      const body={kind:'investment',title:ctx.project.name+' · 投资意见',project_id:id,recipient_id:recipientId,version_id:versionId,payload:{conditions:d.conditions.trim()}}
      if(String(d.amount??'').trim()){const n=Number(d.amount);if(!Number.isFinite(n)||n<0)throw new Error('意向金额须为非负数。');body.payload.amount=n}
      store(id,'I03',d);const rk=attempt(id,'I03',body)
      const item=await post('/collaboration/items',{...body,request_key:rk})
      if(!item?.id || !item.revision)throw new Error('未收到草稿回执，请重试。')
      const sent=await post('/collaboration/items/'+item.id+'/actions',{action:'share',revision:item.revision,request_key:rk+'-send'})
      if(sent?.id!==item.id || !sent.status || sent.status==='draft')throw new Error('未收到发送回执，请重试。')
      clear(id,'I03');return sent
    },
    async cash(ctx,d){
      const id=authorized(ctx),n=Number(d.amount),proof=Number(d.proof)
      if(!/^\d{4}-\d{2}-\d{2}$/.test(d.date||'')||!Number.isFinite(n)||n===0||!ctx.evidence.some(e=>e.id===proof))throw new Error('请填写实际日期、非零金额并选择本项目凭证。')
      const last=ctx.latest,payload={...last?.payload,cashflows:[...ctx.flows,{date:d.date,amount:n}],evidence_ids:[...new Set([...(last?.payload?.evidence_ids||[]),proof])]}
      const body={project_id:id,kind:'investment',title:last?.title || ctx.project.name+' · 现金流',payload,...(last?{record_key:last.record_key,revision:last.revision}:{})}
      store(id,'I07a',d);const rk=attempt(id,'I07a',body)
      const saved=await post('/decision/records',{...body,record_key:body.record_key||rk,request_key:rk})
      if(!saved?.id)throw new Error('未收到现金流回执，请重试。')
      clear(id,'I07a');return saved
    }}
}
