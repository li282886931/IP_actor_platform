export const MAX_MEDIA = 6 * 1024 * 1024
export const intentFields = {artist_name:'艺人或阵容',city:'意向城市',venue:'场馆',description:'演出想法'}
export const financeFields = {expected_attendance:'预计人数（人）',avg_ticket_price:'平均票价（元）',artist_fee:'艺人费用（元）',venue_cost:'场馆费用（元）',marketing_cost:'宣发费用（元）',production_cost:'制作费用（元）'}
export const fields = {...intentFields,...financeFields}
export const hasField = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key)
export function candidatePatch(items, target, selected) {
  const allowed=target==='finance'?financeFields:target==='intent'?intentFields:{}
  const patch={}
  for(const item of (Array.isArray(items)?items:[])) {
    if(!item || !hasField(allowed,item.field) || !selected.includes(item.field))continue
    if(target==='finance' ? Number.isSafeInteger(item.value) && item.value>=0 : typeof item.value==='string' && item.value.trim())patch[item.field]=String(item.value)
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
