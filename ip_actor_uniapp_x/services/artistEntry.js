export const entryCode = /^A(?:11|12[a-d]?|13|14|15|16)$/
export const steps = [
  ['A12','name','艺名','例如：阿南','填写你上台用的名字。'],
  ['A12a','city','常驻城市','例如：成都','可直接填写，不用打开定位。'],
  ['A12b','format','演出形式','','先选最常用的一项。'],
  ['A12c','work_url','作品链接（选填）','粘贴你有权分享的网页链接','没有公开视频，也可以完成名片。'],
  ['A12d','','确认艺人名片','','保存后可找机会。名片不会自动公开或发送。'],
]
export const formats = ['独唱','乐队 / 组合','器乐','其他']
export const statusText = {delivered:'已送达',viewed:'已查看',needs_more:'待补件',invited:'收到演出邀请',declined:'未入选',withdrawn:'已撤回'}
export const openingStatus = {pending:'待核验草稿',open:'公开招募',paused:'已暂停',closed:'已结束',expired:'已截止'}
export const openingTabs = [['all','全部'],['pending','招募草稿'],['open','公开中'],['closed','已结束']]
export const applicationTabs = [['all','全部'],['pending','待看'],['needs_more','待补件'],['replied','已回复']]
export function openingMatches(row, tab) {
  return tab==='all' || row.status===tab || (tab==='closed'&&row.status==='expired')
}
export function applicationMatches(row, tab) {
  return tab==='all' || (tab==='pending'&&['delivered','viewed'].includes(row.status)) ||
    (tab==='needs_more'&&row.status==='needs_more') || (tab==='replied'&&['invited','declined'].includes(row.status))
}
export const openingFields = [
  ['title','招募标题','text',true],['city','城市','text',true],['host','主办方','text',true],
  ['source_url','公开简章来源','url',true],['starts_at','演出时间','datetime-local',true],
  ['deadline_at','投递截止','datetime-local',true],['feedback_at','反馈时间','datetime-local',false],
  ['venue','场地','text',false],['duration_min','演出时长（分钟）','number',false],
  ['compensation','报酬与结算','text',false],['logistics','交通与住宿','text',false],
  ['requirements','硬性要求','text',false],['bonus','加分项','text',false],
]
export const openingFlags = [['newcomers','接受新人'],['work_required','必须附作品链接']]
export function openingPayload(form, now=Date.now()){
  const result={project_id:Number(form.project_id),formats:formats.filter(f=>form.formats?.includes(f))}
  if(!Number.isSafeInteger(result.project_id)||result.project_id<=0)throw Error('请选择有管理职责的项目。')
  if(!result.formats.length)throw Error('请选择演出形式。')
  for(const [key,label,type,required] of openingFields){
    const value=String(form[key]??'').trim()
    if(!value){if(required)throw Error('请填写'+label+'。');continue}
    if(type==='datetime-local'){
      const time=Date.parse(value.replace(' ','T'))
      if(!Number.isFinite(time))throw Error('请填写有效的'+label+'。')
      result[key]=new Date(time).toISOString()
    }else if(type==='number'){
      const n=Number(value)
      if(!Number.isInteger(n)||n<1||n>1440)throw Error('演出时长须为 1 至 1440 分钟。')
      result[key]=n
    }else if(type==='url'&&!/^https?:\/\/[^\s/]+(?:\/[^\s]*)?$/i.test(value))throw Error('请填写有效的公开简章链接。')
    else result[key]=value
  }
  if(Date.parse(result.deadline_at)<=now||result.deadline_at>=result.starts_at)throw Error('投递截止须晚于现在且早于演出时间。')
  if(result.feedback_at&&(result.feedback_at<result.deadline_at||result.feedback_at>=result.starts_at))throw Error('反馈时间须在截止与演出之间。')
  return {...result,newcomers:!!form.newcomers,work_required:!!form.work_required}
}
export function openingActions(status){
  return status==='open'?[['pause','暂停招募'],['close','结束招募']]:
    status==='paused'?[['resume','恢复公开'],['close','结束招募']]:status==='pending'?[['close','结束招募']]:[]
}
export function reviewPayload(action,revision,note='',until=''){
  const body={action,revision,note:note.trim()}
  if(action==='invited'&&!body.note)throw Error('请填写邀请说明。')
  if(action==='needs_more'){
    const time=Date.parse(until.replace(' ','T'))
    if(!body.note||!Number.isFinite(time)||time<=Date.now())throw Error('请说明缺少的材料及补件截止时间。')
    body.supplement_until=new Date(time).toISOString()
  }
  return body
}
export function cardValue(key,value){
  const text=String(value??'').trim()
  if((key==='name'||key==='city')&&(!text||text.length>128))throw Error(key==='name'?'请填写艺名（最多 128 字）。':'请填写常驻城市（最多 128 字）。')
  if(key==='format'&&!formats.includes(text))throw Error('请选择演出形式。')
  if(key==='work_url'&&text&&!/^https?:\/\/[^\s/]+(?:\/[^\s]*)?$/i.test(text))throw Error('请填写有效的网页链接，或跳过。')
  return text
}
export function cardPayload(draft){
  return Object.fromEntries(steps.slice(0,4).map(([,key])=>[key,cardValue(key,draft[key])||null]))
}
export function filterOpenings(rows,filters){
  const city=String(filters.city||'').trim(),date=String(filters.date||'').trim()
  return rows.filter(row=>row.open&&(!city||row.city?.includes(city))&&(!date||row.starts_at?.slice(0,10)===date)&&(!filters.format||row.formats?.includes(filters.format))&&(!filters.newcomers||row.newcomers))
    .sort((a,b)=>Date.parse(a.deadline_at)-Date.parse(b.deadline_at))
}
export function applyPayload(record,form){
  if(!record?.revision)throw Error('请先完成艺人名片。')
  if(!form.available?.trim()||!form.reason?.trim()||!form.consent)throw Error('请填写可演时段、适配理由并确认资料用途。')
  return {card_revision:record.revision,available:form.available.trim(),reason:form.reason.trim(),share_work:!!form.share_work,consent:true}
}
export function displayTime(value){return value?new Date(value).toLocaleString('zh-CN'):'待确认'}
export function entryRequestKey(){return 'artist-entry-'+Date.now()+'-'+Math.random().toString(36).slice(2)}
