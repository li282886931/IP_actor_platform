import {runtime} from './platform.js'

export const preferencePath='/pages/preferences/index'
export function openPreferences(platform=runtime){return platform.navigateTo({url:preferencePath})}

const aliases={B:'B',Organizer:'B',Brand:'BR',G:'G',Government:'G',Investor:'I',Artist:'A',C:'C',Audience:'C'}
const layouts={
  A:{title:'个人档期登记',fields:[]},
  BR:{title:'品牌合作偏好',fields:['goals','cities']},
  B:{title:'项目与协作偏好',fields:['cities','goals','risk_levels']},
  G:{title:'城市与风险偏好',fields:['cities','risk_levels']},
  I:{title:'项目评估偏好',fields:['cities','risk_levels']},
  C:{title:'我的收藏',fields:[]},
}
export const preferenceOptions={
  goals:{title:'合作目标',items:[['曝光','曝光'],['互动','互动'],['转化','转化']]},
  risk_levels:{title:'关注风险级别',items:[['low','低风险'],['medium','中风险'],['high','高风险']]},
}
export function preferenceLayout(user){
  const role=aliases[user?.group_code||user?.role]
  return layouts[role]?{role,...layouts[role]}:null
}
export function focusInitial(layout,data){
  return Object.fromEntries(layout.fields.map(key=>[key,key==='cities'?(data.focus?.cities||[]).join('，'):data.focus?.[key]||[]]))
}
export function preferenceScore(role,focus,record){
  const fields=layouts[role]?.fields||[]
  return (fields.includes('cities')&&focus?.cities?.includes(record?.city)?4:0)
    +(fields.includes('goals')&&focus?.goals?.includes(record?.goal)?2:0)
    +(fields.includes('risk_levels')&&focus?.risk_levels?.includes(record?.risk_level)?1:0)
}
export function focusWrite(layout,data,values,reset=false){
  if(!layout?.fields.length)throw new Error('当前角色没有可编辑的协作偏好。')
  const row=data.personal?.find(r=>r.type==='focus')
  const hidden=Object.fromEntries(Object.entries(row?.payload||data.focus||{}).filter(([key])=>!layout.fields.includes(key)))
  const visible=reset?{}:Object.fromEntries(layout.fields.map(key=>[key,key==='cities'?
    [...new Set(String(values[key]||'').split(/[,，、\n]/).map(city=>city.trim()).filter(Boolean))]:values[key]||[]]))
  if(visible.cities?.length>30)throw new Error('最多可关注 30 个城市。')
  return {type:'focus',record_key:'default',...(row?{revision:row.revision}:{}),
    ...(reset&&!Object.keys(hidden).length?{remove:true}:{payload:{...hidden,...visible}})}
}
export function slotWrite(slot,key){
  function time(date,clock){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(clock))return NaN
    return new Date(date+'T'+clock).getTime()
  }
  const from=time(slot.start_date,slot.start_time),until=time(slot.end_date,slot.end_time)
  if(!Number.isFinite(from)||!Number.isFinite(until)||until<=from)throw new Error('请填写有效时段，结束时间须晚于开始时间。')
  return {type:'availability',record_key:key,payload:{start:new Date(from).toISOString(),end:new Date(until).toISOString(),note:slot.note||''}}
}
export function newPreferenceKey(){
  return 'prefs-'+Date.now()+'-'+Math.random().toString(36).slice(2)
}
export function favoriteName(row,data){
  const p=row.payload||{},id=String(p.target_id)
  if(p.target_type==='artist')return data.artists?.find(a=>String(a.id)===id)?.name||'艺人资料待核对'
  if(p.target_type==='show')return data.shows?.find(s=>String(s.id)===id)?.title||'演出资料待核对'
  return p.target_type==='city'?id:'收藏资料待核对'
}
