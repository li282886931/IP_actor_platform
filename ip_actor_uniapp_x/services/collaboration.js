import { rightsChecklist } from './brand.js'
export const roleKinds={B:['task','invitation','rights'],BR:['brand_demand','rights'],G:['supplement','official_result','impact'],I:['investment'],A:['profile_change'],AD:['task','incident']}
export const kindNames={task:'执行任务',invitation:'合作邀请',rights:'合作权益',brand_demand:'品牌需求',supplement:'补充材料',official_result:'审批结果登记',impact:'实际成效登记',investment:'投资意见',profile_change:'资料修改申请',incident:'异常分派'}
export const actionNames={share:'发送事项',edit:'修改内容',withdraw:'撤回',reply:'回复',decline:'拒绝',confirm:'确认权益',deliver:'提交交付',approve:'验收通过',return:'退回补充',dispute:'提出争议',start:'接收并开始',submit:'提交结果'}
export function actionBody(item,action,note='',payload) {
  if(!item?.actions?.includes(action) || !actionNames[action])throw new Error('当前状态不能执行此操作，请刷新。')
  if(!Number.isSafeInteger(item.revision) || item.revision<1)throw new Error('事项版本无效，请刷新。')
  const value=String(note || '').trim()
  if(['return','dispute','decline','reply','deliver','submit'].includes(action) && !value)throw new Error('请填写实际处理结果或原因。')
  if(value.length>5000)throw new Error('处理结果请控制在 5000 字以内。')
  if(action==='edit' && !payload)throw new Error('请填写修改内容。')
  return {action,revision:item.revision,note:value,...(payload && ['edit','deliver','approve'].includes(action)?{payload}:{})}
}
export const recipients={task:['root','Organizer','Brand','Government','Investor','Artist'],invitation:['Brand','Investor','Artist'],rights:['Organizer','Brand'],brand_demand:['Organizer'],supplement:['Organizer'],official_result:['Organizer','root'],impact:['Organizer','root'],investment:['Organizer'],profile_change:['root'],incident:['root','Organizer']}
const source=['authority','reference','source_url','recorded_at','result']
export const fields={task:['instructions','due_date'],invitation:['purpose','start','end'],rights:['deliverables','due_date','acceptance','amount'],brand_demand:['goal','city','audience','resources','budget'],supplement:['materials','due_date'],official_result:source,impact:[...source,'value','unit','region','period'],investment:['conditions','amount'],profile_change:['name','tags','profile'],incident:['source_type','source_id','instructions']}
export const labels={instructions:'执行要求',due_date:'截止日期',purpose:'邀请目的',start:'开始时间',end:'结束时间',deliverables:'权益交付清单',acceptance:'验收标准',amount:'金额（元，可选）',goal:'合作目标（曝光、互动或转化）',city:'目标城市',audience:'目标受众',resources:'可提供资源',budget:'预算（元，可选）',materials:'待补材料',authority:'发文机构',reference:'官方文号',source_url:'原始来源链接',recorded_at:'来源登记时间',result:'登记结果',value:'实际数值',unit:'单位',region:'成效地域',period:'统计期间',conditions:'投资条件',name:'艺人名称',tags:'艺人标签',profile:'艺人介绍',source_type:'异常类型（job 或 quality）',source_id:'来源编号'}
export function collaborationBody(prefix,form,context,user) {
  if (!(roleKinds[prefix] || []).includes(form.kind)) throw new Error('缺少发起此类事项的权限。')
  if (!String(form.title || '').trim()) throw new Error('请填写事项标题。')
  const member=(context.members || []).find(m=>m.id===Number(form.recipient_id))
  if (!member || member.id===user.id || !recipients[form.kind].includes(member.group_code)) throw new Error('请选择有权限的处理人。')
  const body={kind:form.kind,title:form.title.trim(),recipient_id:member.id,payload:{}}
  const project=(context.projects || []).find(p=>p.id===Number(form.project_id))
  if(form.kind!=='profile_change'){if(!project)throw new Error('请选择授权项目。');body.project_id=project.id}
  if(['investment','invitation'].includes(form.kind)) {
    body.version_id=form.kind==='invitation'?project.current_version_id:Number(form.version_id)
    if(!body.version_id || !(project.versions || []).some(v=>v.id===body.version_id))throw new Error('请选择真实测算版本。')
  }
  const optional=['amount','budget','start','end','due_date','name','tags','profile']
  for(const key of fields[form.kind]) {
    const value=form[key]
    if(value==null || String(value).trim()===''){if(!optional.includes(key))throw new Error('请填写'+labels[key]+'。');continue}
    if(['amount','budget','source_id','value'].includes(key)){const n=Number(value);if(!Number.isFinite(n) || key!=='value' && n<0)throw new Error(labels[key]+'格式错误。');body.payload[key]=n}
    else if(['start','end','recorded_at'].includes(key)){const date=new Date(value);if(!Number.isFinite(date.getTime()))throw new Error('时间格式错误。');body.payload[key]=date.toISOString()}
    else body.payload[key]=key==='profile'?{introduction:value}:value
  }
  return {...body,payload:form.kind==='rights'?rightsDetails(form,body.payload):body.payload}
}

export function rightsDetails(form,payload) {
  return {...payload, ...(form.rights_type ? {rights_type:form.rights_type} : {}),
    ...(form.checklist !== undefined ? {checklist:rightsChecklist(form.checklist)} : {})}
}
