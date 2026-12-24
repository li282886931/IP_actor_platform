// Shared artist screens: only project-scoped collaboration and actual recorded data.
export const titles={A01:'艺人概览',A02:'演出邀请与履约',A03:'提交履约结果',A04:'任务结果已提交',A06:'动态作品与成长',A07:'艺人履约指引与结果',A08:'艺人资料作品与粉丝活动',A09:'同行对比与评分解释',A10:'城市巡演机会与需求信号',A10D:'城市巡演机会与需求信号 · 数据助手'}
export const next={A01:['A02','A07','A08'],A02:['A03','A10'],A03:['A04','A02'],A04:['A03','A01'],A06:['A08','A09'],A07:['A02','A03','A06'],A08:['A06','A09','A10'],A09:['A10','A08'],A10:['A10D','A02'],A10D:['A10','A02']}
export const artistBoardIntro={
  A02:'查看发给你的演出邀请、档期和履约任务。',
  A08:'维护本人的艺人档案，查看已发布作品、巡演登记和粉丝活动。',
}
const status={draft:'草稿',shared:'待处理',in_progress:'执行中',needs_more:'待补充',submitted:'已提交 · 待验收',accepted:'已验收',replied:'已回复',declined:'已拒绝',withdrawn:'已撤回',verified:'已核验',pending:'待核验'}
const st=s=>status[s]||'待核对'
export async function loadArtistBoard(code,get){
  const [workspace,collab,decision,artists,shows]=await Promise.all([
    get('/workspaces/artist'),get('/collaboration'),['A01','A06','A08','A09'].includes(code)?get('/decision/workspace'):{},
    code==='A09'?get('/artists'):[],code==='A09'?get('/shows'):[]])
  return {workspace,collab,decision,artists,shows}
}
export function artistBoard(code,data,d,userId){
  const {workspace:w,collab:c,decision:v,artists,shows}=data, artist=w.artist,projects=w.projects||[],items=c.items||[]
  const assigned=items.filter(i=>userId!=null && i.recipient_id===userId && i.status!=='draft')
  const tasks=assigned.filter(i=>i.kind==='task'),invites=assigned.filter(i=>i.kind==='invitation')
  const records=(v.records||[]).filter(r=>artist && r.payload?.artist_id===artist.id),posts=records.filter(r=>r.kind==='artist_post')
  const panels=[],fields=[],actions=[]
  function panel(title,rows=[],note=''){panels.push({title,rows,note})}
  const select=(key,label,opts)=>fields.push({key,label,opts}),input=(key,label,type='text')=>fields.push({key,label,type})
  const go=(to,label)=>actions.push({to,label})
  const pick=(xs,key)=>xs.find(i=>String(i.id)===String(d[key]))||(!d[key]?xs[0]:null)
  const row=(a,b,s)=>[a,String(b??'待补齐'),s||'']
  const pr=projects.map(p=>row(p.name,p.city||'城市待定',p.schedule||'档期待定'))
  let item=null
  if(code==='A01'){
    panel('本人工作台',[row('关联演出',projects.length),row('履约任务',tasks.length),row('成长数据',(v.growth||[]).length?'已核验':'待补齐')])
    panel('邀约与任务',[...invites,...tasks].map(i=>row(i.title,i.payload?.purpose||i.payload?.instructions,st(i.status))))
  }else if(code==='A02'||code==='A03'){
    const xs=code==='A02'?invites:tasks.filter(i=>i.actions?.some(a=>['start','submit'].includes(a)))
    item=pick(xs,'item')
    if(xs.length)select('item',code==='A02'?'本人演出邀请':'分派给我的任务',[...(!item?[[String(d.item),'请重新选择']]:[]),...xs.map(i=>[String(i.id),i.title])])
    if(item){panel(code==='A02'?'演出邀请详情':item.title,[
      ...(code==='A02'?[row('邀请',item.title,st(item.status)),row('邀请方',item.owner_name)]:[]),
      row('要求',item.payload?.purpose||item.payload?.instructions,code==='A03'?st(item.status):''),
      row('项目',projects.find(p=>p.id===item.project_id)?.name||c.projects?.find(p=>p.id===item.project_id)?.name,item.version_id?'版本 #'+item.version_id+(item.version_changed?' · 已有更新':''):''),
      ...(item.next_user_id?[row('下一处理人',c.members?.find(m=>m.id===item.next_user_id)?.name)]:[]),
      row(code==='A02'?'邀请档期':'任务截止',code==='A02'?[item.payload?.start,item.payload?.end].filter(Boolean).join(' 至 ')||'档期待确认':item.payload?.due_date||'截止时间待补齐',item.availability_conflict?'档期冲突':''),
      ...(item.payload?.evidence_ids?.length?[row('关联材料编号',item.payload.evidence_ids.join('、'))]:[])])
      const permitted=(item.actions||[]).filter(a=>(code==='A02'?['reply','decline']:['start','submit']).includes(a))
      if(permitted.some(a=>a!=='start'))input('note','处理说明','textarea')
      if(permitted.includes('submit'))input('proof','项目证明材料编号（逗号分隔）')
      permitted.forEach(a=>actions.push({action:a,label:{start:'开始执行',submit:'提交任务结果',reply:'回应邀请',decline:'拒绝邀请'}[a]}))
    }else panel(code==='A02'?'本人演出邀请':'可提交的履约任务',[],code==='A02'?'收到演出邀请后，可在这里查看邀请方、档期并回应。':'仅列出当前可开始或提交的本人任务。')
    if(code==='A02')panel('分派给我的履约任务',tasks.map(i=>row(i.title,i.payload?.due_date?'截止：'+i.payload.due_date:'截止时间待补齐',[st(i.status),i.version_id?'版本 #'+i.version_id:'',i.payload?.evidence_ids?.length?'材料 #'+i.payload.evidence_ids.join('、#'):''].filter(Boolean).join(' · '))), '任务要求与提交入口见「提交履约结果」。')
    panel(code==='A02'?'已授权的关联演出':'确认提交范围',code==='A02'?pr:[],code==='A02'?'邀请及档期以对方确认记录为准。':'仅发送给该任务的验收人；提交失败可从草稿重试。')
  }else if(code==='A04'){
    panel('履约回执',tasks.filter(i=>['submitted','accepted','needs_more'].includes(i.status)).map(i=>row(i.title,st(i.status),i.payload?.last_note||i.owner_name)), '退回后可补件重提；无回执表示尚无可展示的提交记录。')
  }else if(code==='A06'){
    input('title','动态标题');input('content','动态正文','textarea');input('link','作品或官方链接')
    select('project','关联项目',[['','不关联'],...projects.map(p=>[String(p.id),p.name])])
    actions.push({action:'draft',label:'保存动态草稿'});if(artist)actions.push({action:'publish',label:'公开发布动态'})
    panel('本人作品与动态',posts.map(r=>row(r.title,r.payload?.content,'已发布')), '草稿仅保存在当前设备；点击公开发布后才进入空间动态。')
    panel('已核验的城市趋势与收入',(v.growth||[]).map(r=>row(r.city,r.fan_count==null?'人数待补齐':r.fan_count+' 人',r.monetization==null?'收入待补齐':r.monetization+' 元')))
  }else if(code==='A07'){
    select('goal','本次想处理什么？',[['A02','演出邀约'],['A03','履约任务'],['A06','作品动态']])
    panel('三步操作指引',[row('1','核对本人身份'),row('2','选择邀约或履约任务'),row('3','查看要求并提交材料')])
    panel('结果与来源',[row('本人档案',artist?.name||'尚未关联艺人资料'),row('演出邀约',invites.length),row('履约任务',tasks.length)])
    go(['A02','A03','A06'].includes(d.goal)?d.goal:'A02','继续处理')
  }else if(code==='A08'){
    panel('我的艺人资料',artist?[row('艺名',artist.name),row('音乐风格',artist.tags||'待补齐'),row('个人介绍',artist.profile?.introduction||artist.profile?.summary||'待补齐')]:[],artist?'资料修订由管理员核验。':'尚未关联艺人资料。可先填写并发送给管理员核验。')
    const changes=items.filter(i=>userId!=null && i.kind==='profile_change' && i.owner_id===userId)
    if(changes.length)panel('我的资料核验记录',changes.map(i=>row(i.title,({shared:'待管理员核验',accepted:'已核验',needs_more:'待补充'})[i.status]||st(i.status))))
    panel('我的作品',posts.filter(p=>p.payload?.post_type==='work').map(p=>row(p.title,p.payload.link||p.payload.content,'本人发布 · 空间可见')))
    panel('巡演登记',projects.map(p=>row(p.name,[p.city,p.venue].filter(Boolean).join(' · ')||'城市与场馆待补齐',p.schedule?'登记档期：'+p.schedule:'档期待确认')), '登记档期以主办方的正式确认记录为准。')
    panel('粉丝活动与直播',posts.filter(p=>['support','live'].includes(p.payload?.post_type)).map(p=>row(p.title,p.payload.content,[p.payload.scheduled_at,'本人发布 · 空间可见'].filter(Boolean).join(' · '))))
    const metrics=records.flatMap(r=>{
      if(r.kind!=='artist_metrics'||r.status!=='verified'||!r.payload?.evidence_ids?.length)return []
      const evidence=(v.projects||[]).find(p=>p.id===r.project_id)?.evidences||[]
      const sources=r.payload.evidence_ids.map(id=>evidence.find(e=>e.id===id&&e.status==='verified'))
      return sources.every(Boolean)?[[r,sources]]:[]
    })
    panel('已核验的粉丝与收入资料',metrics.map(([r,sources])=>{
      const p=r.payload
      const amounts=[['演出费',p.artist_fee],['赞助',p.sponsorship],['周边收入',p.merchandise],['直播收入',p.live_income]]
      return row([p.city,p.observed_at].filter(Boolean).join(' · ')||r.title,
        [p.fan_count!=null?'粉丝 '+p.fan_count+' 人':'',...amounts.filter(([,value])=>value!=null).map(([label,value])=>label+' '+value+' 元')].filter(Boolean).join(' · ')||'暂无记录',
        '来源：'+sources.map(e=>e.name||'材料 #'+e.id).join('、')+' · 仅本人可见')
    }), '仅展示当前账号可访问且已核验的资料。')
  }else if(code==='A09'){
    const peers=artists.filter(a=>a.id!==artist?.id),peer=pick(peers,'peer')
    select('peer','公开对比艺人',peers.map(a=>[String(a.id),a.name]))
    for(const a of [artist,peer].filter(Boolean))panel(a.name,[row('资料标签',a.tags||'待补齐'),...shows.filter(s=>s.artist_id===a.id).map(s=>row(s.title,s.city,s.date))],'公开演出登记不代表实际举办或票房。')
    const scores=records.filter(r=>r.kind==='artist_benchmark')
    panel('评分依据',scores.flatMap(r=>[row(r.title,r.payload.source,'规则版本 '+r.payload.rule_version_id+' · '+st(r.status)),...(r.result?.dimensions||[]).map(k=>row(k.label||k.key,'权重 '+k.weight+' · 原值 '+(k.raw_value??'待补齐'),k.formula))]), '只展示已保存的评分版本；热度与票务实绩分列。')
    actions.push({action:'draft',label:'保存对比草稿'})
  }else{
    input('city','意向城市');input('date','可演日期','date');input('venue','场馆条件与报价来源')
    select('format','合作方式',[['巡演','巡演'],['专场','专场'],['活动','活动']])
    const match=city=>!d.city||city?.includes(d.city.trim())
    panel('城市需求信号',(w.city_signals||[]).filter(s=>match(s.city)).map(s=>row(s.city,s.month+' · '+s.people+' 人想看',s.source)),'关注、候补与问卷不能折算为销量。')
    panel('档期与合作机会',projects.filter(p=>match(p.city)).map(p=>row(p.name,p.city,p.schedule||'档期待确认')).concat(invites.filter(i=>match(projects.find(p=>p.id===i.project_id)?.city)).map(i=>row(i.title,i.payload?.start||'日期待确认',i.availability_conflict?'档期冲突':st(i.status)))),'正式合同或回执确认前，不发布巡演、不开放售票。')
    actions.push({action:'draft',label:'保存意向草稿'})
  }
  return {panels,fields,actions,item}
}
export function artistCommand(action,item,d,key){
  if(action==='publish'){
    if(!d.title?.trim()||!d.content?.trim())throw Error('请填写动态标题与正文。')
    if(d.link&&!/^https?:\/\/[^\s/]+(?:\/[^\s]*)?$/i.test(d.link.trim()))throw Error('请填写有效的官方链接。')
    return ['/decision/records',{kind:'artist_post',title:d.title.trim(),record_key:key,request_key:key,project_id:Number(d.project)||null,payload:{content:d.content.trim(),link:d.link?.trim()||'',post_type:d.link?'work':'update'}}]
  }
  if(!item?.actions?.includes(action))throw Error('当前任务状态已变化，请刷新。')
  if(action!=='start'&&!d.note?.trim())throw Error('请填写处理说明。')
  const ids=(d.proof||'').trim().split(/[,，]/).map(s=>s.trim()).filter(Boolean)
  if(action==='submit'&&ids.some(s=>!/^\d+$/.test(s)||!Number.isSafeInteger(Number(s))||Number(s)<1))throw Error('证明材料编号须为正整数。')
  return ['/collaboration/items/'+item.id+'/actions',{action,revision:item.revision,note:d.note?.trim()||'',request_key:key,...(action==='submit'&&ids.length?{payload:{evidence_ids:[...new Set(ids.map(Number))]}}:{})}]
}
