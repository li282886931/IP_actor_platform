export const MAX_MEDIA = 6 * 1024 * 1024
export const intentFields = {name:'项目名称',artist_name:'艺人或阵容',city:'意向城市',venue:'场馆',schedule:'档期',description:'演出想法'}
export function mergeIntentInput(draft,patch){
  const next={...draft,...patch}
  if(('venue' in patch && patch.venue!==draft.venue)||('city' in patch && patch.city!==draft.city)){
    delete next.venue_id;delete next.venue_source
    if(!('venue_capacity' in patch))delete next.venue_capacity
    if(!('venue' in patch))delete next.venue
  }
  if('artist_name' in patch && patch.artist_name!==draft.artist_name)delete next.artist_id
  return next
}
export const financeFields = {expected_attendance:'预计人数（人）',avg_ticket_price:'平均票价（元）',artist_fee:'艺人费用（元）',venue_cost:'场馆费用（元）',marketing_cost:'宣发费用（元）',production_cost:'制作费用（元）'}
export const intakeNumericFields = {venue_capacity:'场馆容量（座）',...financeFields,available_funds:'已落实资金（元）',budget_limit:'预算上限（元）'}
export const intakeDateFields = {entry_date:'进场日期（草稿）',exit_date:'撤场日期（草稿）'}
export const projectTypes = {concert:'演唱会',festival:'音乐节',show:'专场演出'}
export const intakeFields = {...intentFields,type:'演出类型',...intakeDateFields,...intakeNumericFields,ticket_tiers:'票档'}
export const fields = intakeFields
export const hasField = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key)
const nonNegativeInt = value => Number.isSafeInteger(value) && value >= 0
const validTier = tier => tier && typeof tier.name==='string' && nonNegativeInt(tier.price) && nonNegativeInt(tier.quantity)
export function candidateValue(item) {
  if (item.field==='ticket_tiers' && Array.isArray(item.value)) return item.value.filter(validTier).map(t=>
    `${t.name ? t.name+' ' : ''}${t.price} 元 × ${t.quantity} 张`).join('；')
  if (item.field==='type' && hasField(projectTypes,item.value)) return projectTypes[item.value]
  return String(item.value ?? '')
}
export function candidatePatch(items, target, selected) {
  const allowed=target==='finance'?financeFields:target==='intake'?intakeFields:target==='intent'?intentFields:{}
  const patch={}
  for(const item of (Array.isArray(items)?items:[])) {
    if(!item || !hasField(allowed,item.field) || !selected.includes(item.field))continue
    if(item.field==='ticket_tiers') {
      if(Array.isArray(item.value) && item.value.length && item.value.every(validTier))patch[item.field]=item.value
    } else if(item.field==='type') {
      if(hasField(projectTypes,item.value))patch.type=item.value
    } else if(hasField(intakeNumericFields,item.field) ? nonNegativeInt(item.value) : typeof item.value==='string' && item.value.trim()) {
      patch[item.field]=String(item.value)
    }
  }
  return patch
}
export function readBrowserMedia(file) {
  if(!file || !file.size || file.size>MAX_MEDIA)return Promise.reject(new Error('请选择 6 MB 以内的文件'))
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve({name:file.name,data:String(reader.result).split(',')[1]})
    reader.onerror=()=>reject(new Error('文件读取失败'))
    reader.readAsDataURL(file)
  })
}
