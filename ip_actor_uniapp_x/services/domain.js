// Pure business contracts, shared with the React workbench and unit tests.
import { intakeNumericFields } from './harness.js'
// Cached sessions can outlive the server upgrade.
export function upgradeStoredUser(user) {
  if (!user) return user
  const legacy = {B:'Organizer', G:'Government', C:'Audience'}
  const result = {...user}
  for (const key of ['group_code','role']) {
    if (Object.prototype.hasOwnProperty.call(legacy,user[key])) result[key]=legacy[user[key]]
  }
  return result
}
export const roles = {B:'主办方',I:'资方',BR:'品牌方',G:'政府 / 文旅',A:'艺人',C:'观众',AD:'管理员',X:'账号',H:'数据调用'}
export const rolePrefix = {Organizer:'B',Investor:'I',Brand:'BR',Government:'G',Artist:'A',Audience:'C',root:'AD',Admin:'AD'}
export function baseCode(code) { return code.replace(/D$|F\d+$|V\d+$/,'').replace(/([A-Z]+\d+)[a-z]$/,'$1') }
export function canVisit(screen, user) {
  if (!screen || !user) return false
  const prefix=rolePrefix[user.can_manage_users ? 'Admin' : user.group_code || user.role] || 'C'
  return screen.role===prefix || screen.role==='X' || (screen.role==='H' && ['B','AD'].includes(prefix))
}
export function category(screen) {
  if (!screen) return 'permission'
  if (screen.code==='B02a') return 'venues'
  if (screen.code==='B02b') return 'artists'
  if (screen.code==='B02c') return 'finance'
  if (screen.code==='B02d') return 'next'
  const code=baseCode(screen.code), title=screen.title
  if (code==='X00') return 'login'
  if (code==='X01') return 'permission'
  if (screen.role==='AD') return code==='AD01' ? 'users' : 'sources'
  if (screen.role==='H') return 'sources'
  if (code==='B01' || code==='B11') return 'home'
  if (code==='B02' || code==='B25') return 'intent'
  if (code==='B12') return 'judgment'
  if (code==='B13') return 'next'
  if (code==='B03' && !/测算/.test(title)) return 'venues'
  if (/报告|存档/.test(title)) return 'reports'
  if (/待办|执行|签署|报批|版权|卡点/.test(title)) return 'tasks'
  if (/测算|情景|票价|成本|预算|现金流|回报|止损/.test(title)) return 'finance'
  if (/风险|红线|否决|预警/.test(title)) return 'risks'
  if (/票务|订单|购票|候补|核销|退改|配额|开票|渠道|销售/.test(title)) return 'ticketing'
  if (/资料|来源|数据|附件|回填|补件/.test(title)) return 'data'
  if (/概览|工作台|首页|发现/.test(title)) return 'overview'
  return 'records'
}
export function queryFor(screen, projectId) {
  const kind=category(screen), pid=Number(projectId)
  const valid=Number.isSafeInteger(pid) && pid>0
  if (['login','intent','next','permission'].includes(kind)) return null
  if (kind==='users') return '/users'
  if (kind==='sources') return '/data-sources'
  if (kind==='home' || kind==='overview' || kind==='records') return '/decision/workspace'
  if (kind==='venues') return '/miniapp/screens/S24'+(valid?'?project_id='+pid:'')
  if (kind==='artists') return '/artists'
  if (kind==='ticketing' && screen.role==='C') return '/collaboration'
  if (kind==='tasks' && screen.role!=='B') return '/collaboration'
  if (!valid) return null
  if (kind==='reports') return '/projects/'+pid+'/report-suites'
  if (kind==='finance') return '/projects/'+pid+'/versions'
  if (kind==='ticketing') return '/miniapp/screens/S64?project_id='+pid
  if (kind==='risks') return '/risks?project_id='+pid
  if (kind==='tasks') return '/tasks?project_id='+pid
  if (kind==='data' || kind==='judgment') return '/projects/'+pid+'/data-context'
  return null
}
export function cleanText(value) {
  return String(value ?? '').replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi,'')
    .replace(/<reasoning_content\b[^>]*>[\s\S]*?<\/reasoning_content>/gi,'')
    .replace(/<\/?(?:think|reasoning_content)[^>]*>/gi,'')
}
const labels={name:'名称',title:'事项',city:'城市',venue:'场馆',schedule:'档期',status:'状态',
  artist_name:'艺人',expected_attendance:'预计人数',avg_ticket_price:'平均票价',venue_capacity:'容量',
  total_revenue:'收入',profit:'利润',net_profit:'净利润',total_cost:'总成本',breakeven_attendance:'保本人数',funding_gap:'资金缺口',roi:'回报率',
  source_url:'来源链接',published_at:'发布日期',captured_at:'采集时间',description:'说明',
  source:'来源',notes:'备注',content:'内容',data_status:'数据状态',version_no:'版本',type:'类型',
  artist_fee:'艺人费用',venue_cost:'场馆费用',marketing_cost:'宣发费用',production_cost:'制作费用',
  available_funds:'已落实资金',capacity:'容量',quote:'报价',due_date:'截止日期',verification_status:'核验状态'}
export function displayRows(data) {
  const rows=Array.isArray(data) ? data : data?.items || data?.projects || data?.sources || data?.records || data?.reservations || []
  if (!Array.isArray(rows)) return []
  return rows.map((row,index)=>({id:row.id ?? index,title:cleanText(row.title || row.name || row.source_name || row.label || '记录'),
    status:cleanText(row.status || row.verification_status || ''),
    fields:Object.entries({...row,...(row.finance_snapshot || row.finance_result || {}),...financeSummary(row)}).filter(([k,v])=>k in labels && v!=null && typeof v!=='object')
      .map(([k,v])=>({label:labels[k],value:cleanText(v)})),raw:row}))
}
function financeSummary(row) {
  const scenario=(row.scenarios || row.finance_result?.scenarios)?.neutral
  return scenario ? {total_revenue:scenario.revenue,profit:scenario.profit} : {}
}
export function sourceRows(data) {
  if (!Array.isArray(data?.sources)) return displayRows(data)
  return data.sources.flatMap(source=>displayRows([{...source,name:source.source_name},...(source.excerpts || []).map(row=>({...row,id:String(source.source_id)+':'+row.record_id,name:row.metric_key || '来源摘录'}))]))
}
export function userPayload(fields) {
  const result={account:String(fields.account || '').trim(),name:String(fields.name || '').trim(),password:String(fields.password || ''),phone:String(fields.phone || '').trim(),group_code:fields.group_code}
  if (!result.account || !result.name || !result.password) throw new Error('请填写账号、姓名和密码。')
  if (!['Organizer','Investor','Brand','Government','Artist','Audience'].includes(result.group_code)) throw new Error('请选择角色。')
  if (result.phone && !/^1\d{10}$/.test(result.phone)) throw new Error('请输入有效的手机号。')
  if (result.group_code==='Artist' && fields.artist_id != null && fields.artist_id !== '') {
    result.artist_id=Number(fields.artist_id)
    if (!Number.isSafeInteger(result.artist_id) || result.artist_id<1) throw new Error('请选择有效的艺人资料。')
  }
  return result
}
export function validateIntent(fields) {
  if (![fields.name,fields.artist_name,fields.city,fields.description].some(v=>String(v||'').trim())) {
    throw new Error('请至少填写艺人、城市或演出想法中的一项。')
  }
  const {budget_limit,entry_date,exit_date,...body}=fields
  for(const key of [...Object.keys(intakeNumericFields).filter(key=>key!=='budget_limit'),'ticket_tiers'])delete body[key]
  return { ...body, ...intakeParameters(fields), name:String(fields.name || fields.artist_name || fields.city || '演出意向').trim(),
    type:fields.type || 'concert',artist_name:String(fields.artist_name||'').trim(),city:String(fields.city||'').trim() }
}
export function intakeParameters(fields) {
  const body={}
  const integer=(value,label)=>{
    if(value==null || String(value).trim()==='' || !Number.isSafeInteger(Number(value)) || Number(value)<0) {
      throw new Error(label+'须为非负整数。')
    }
    return Number(value)
  }
  for(const [key,label] of Object.entries(intakeNumericFields)) {
    if(key!=='budget_limit' && fields[key]!=null && String(fields[key]).trim()!=='')body[key]=integer(fields[key],label)
  }
  if(Array.isArray(fields.ticket_tiers) && fields.ticket_tiers.length)body.ticket_tiers=fields.ticket_tiers.map(tier=>({
    ...tier, price:integer(tier.price,'票档价格'), quantity:integer(tier.quantity,'票档张数'),
  }))
  return body
}
export function financePayload(fields, projectId) {
  const payload={project_id:Number(projectId)}
  if (!Number.isSafeInteger(payload.project_id) || payload.project_id<1) throw new Error('请先选择项目。')
  for(const key of ['expected_attendance','avg_ticket_price','artist_fee','venue_cost','marketing_cost','production_cost']) {
    const raw=fields[key]
    if (raw==null || String(raw).trim()==='') throw new Error('请补齐人数、票价与四项成本，再进行测算。')
    const value=Number(raw)
    if (!Number.isSafeInteger(value) || value<0) throw new Error('人数、票价和成本须为非负整数，金额单位为元。')
    payload[key]=value
  }
  return payload
}
export function draftKey(user, tenant, kind='intent') { return 'ruiyin:'+kind+':'+(user?.id||0)+':'+(tenant?.id||0) }
export function reportFilePath(projectId,suiteId,key,preview=false) {
  if (![projectId,suiteId].every(v=>Number.isSafeInteger(Number(v)) && Number(v)>0)) throw new Error('请先选择项目和报告版本。')
  if (key && !/^R0[1-5]$/.test(key)) throw new Error('报告编号无效。')
  return '/projects/'+projectId+'/report-suites/'+suiteId+'/download'+(key?'?file='+key+'&preview='+preview:'')
}
