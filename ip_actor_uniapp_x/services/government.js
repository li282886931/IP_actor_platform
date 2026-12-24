export const steps=['G07','G06','G08','G08','G02','G02','G03','G09']
export const goals={'安全材料':'G02','资产盘活':'G06','文旅成效':'G09'}
export const next={G01:'G02',G02:'G03',G03:'G04',G04:'G02',G06:'G09',G07:'G02',G08:'G02',G09:'G06',G09D:'G09'}
const empty='暂无记录'
const shown=v=>v==null||v===''?empty:String(v)
export function governmentModel(work,collab,decision,id) {
 const projects=work.projects||[],p=projects.find(x=>x.id===Number(id))||projects[0],items=(collab.items||[]).filter(x=>p&&x.project_id===p.id)
 const records=(decision.records||[]).filter(x=>p&&x.project_id===p.id),impact=records.find(x=>x.kind==='impact'&&x.status==='verified'),asset=records.find(x=>x.kind==='asset')
 const venue=(work.venues||[]).find(v=>p?.venue_id===v.id)
 const official=items.filter(i=>i.kind==='official_result' && !['draft','withdrawn','declined'].includes(i.status))
 const officialRow=(label,re)=>{const item=official.find(i=>re.test([i.title,i.payload?.authority].join(' ')));return [label,shown(item?.payload?.reference),item?'已登记，待核对原件':empty]}
 const spend=impact?.payload?.visitor_spend
 const rows=[officialRow('文旅受理',/文旅|文化/),officialRow('公安安全许可',/公安/),['场馆消防资料',shown(venue?.source),venue?.fire_safety_status==='verified'?'资料已核验':venue?'待核验':empty],['成效凭证',(impact?.payload?.evidence_ids||[]).join('、')||empty,impact?'已核验':empty]]
 const supplements=items.filter(i=>i.kind==='supplement')
 return {projects,p,items,records,asset,impact,venue,rows,supplements,spend:spend==null?empty:spend+' 元',pending:supplements.filter(x=>['shared','needs_more','replied','submitted','in_progress'].includes(x.status)).length,
  siteInputs:[['场馆资产',venue?.name||p?.venue||empty],['城市条件',[p?.city,p?.schedule].filter(Boolean).join(' · ')||empty],['补贴依据',empty],['绿色条件','需当地文旅确认']],
  impactInputs:[['统计范围',[impact?.payload?.city||p?.city,impact?.payload?.period].filter(Boolean).join(' · ')||empty],['真实来源',(impact?.payload?.evidence_ids||[]).join('、')||empty],['补贴实绩','申请、批复与到账须分别核验'],['核验方法','核对期间、样本范围和凭证']],
  siteResults:[['项目匹配',venue?.capacity==null?empty:venue.capacity+' 人','容量与可售数量须分别核对'],['报批节点',official.length+' 条已登记','以当地要求及正式文号为准'],['承接结论','待核验','项目匹配不代表审批通过']],
  impactResults:[['消费影响',spend==null?empty:spend+' 元','已核验记录中的直接消费'],['补贴验收',shown(impact?.payload?.subsidy),'登记金额不代表实际到账'],['报告结果',impact?.title||empty,'缺实证不估算综合收益']]}
}
export function supplementBody(p,f){if(!p||!f.materials?.trim()||!f.due_date||!Number(f.recipient))throw new Error('请补齐待补材料、截止日期和主办方处理人')
 return {kind:'supplement',project_id:p.id,recipient_id:Number(f.recipient),title:f.materials.trim().slice(0,90),payload:{materials:f.materials.trim()+(f.note?.trim()?'\n说明：'+f.note.trim():''),due_date:f.due_date}}
}
export async function sendSupplement(post,project,fields,key){
 const row=await post('/collaboration/items',{...supplementBody(project,fields),request_key:key})
 if(!row?.id||!row.revision)throw new Error('未取得补件记录，请重试')
 return post('/collaboration/items/'+row.id+'/actions',{action:'share',revision:row.revision,request_key:key+'-send'})
}
export const assetFields=[['title','资产名称'],['city','资产城市'],['capacity','可用容量（人）','number'],['activation_cost','盘活投入（元）','number'],['evidence_ids','凭证编号（逗号分隔）']]
export const impactFields=[['title','记录名称'],['city','统计城市'],['period','统计期间'],['visitor_spend','观众直接消费（元）','number'],['subsidy','登记补贴金额（元）','number'],['evidence_ids','凭证编号（逗号分隔）']]
export function recordBody(kind,p,f,key){
 if(!p||!f.title?.trim())throw new Error('请选择项目并填写记录名称')
 const payload=kind==='asset'?{category:f.category||'venue'}:{}
 for(const [k,,type] of kind==='asset'?assetFields:impactFields){if(k==='title'||f[k]==null||f[k]==='')continue
 if(k==='evidence_ids'){const ids=String(f[k]).split(/[,，]/).map(s=>Number(s.trim()));if(ids.some(n=>!Number.isSafeInteger(n)||n<=0))throw new Error('凭证编号须为正整数');payload[k]=ids}
 else if(type==='number'){const n=Number(f[k]);if(!Number.isFinite(n)||n<0)throw new Error('数量和金额不能为负数');payload[k]=n}
 else payload[k]=String(f[k]).trim()}
 return {kind,title:f.title.trim(),project_id:p.id,record_key:key,request_key:key,payload}
}
