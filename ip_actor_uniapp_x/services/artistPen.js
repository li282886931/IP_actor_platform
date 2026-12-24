import layouts from '../pen/artistLayout.json'
import {artistBoard} from './artistBoards.js'
export const targets=['A07','A10','A08','A09','A02','A10','A03','A06']
export const defaultStep={A01:4,A02:5,A03:7,A04:7,A06:8,A07:7,A08:3,A09:4,A10:4,A10D:4}
const aliases={
 'gP6Xt GNURH':'intro','r26ti hS1Pp':'projects','f7sJUK Y5P7He':'tasks','r1b14F W5qvLj':'assigned','dyUOy Pm6xr':'growth',
 'i2uIu I0Lyce JQsia':'invitation','b7joLU ByC5s L4a9tp ZmYQS mNgx6 Wkj4Z WEqun':'artist','VMizG If42U BxarH':'binding',
 'C6JbI gWw0s x6IAje':'taskStatus','oHtQJ rN3qg RXBxw':'profileStatus','CSl3d':'version','XeXHz eawog':'task','iBhXb icGti':'note','XPg5v':'state',
 'kkWFc aEzK4':'receiptTitle','Wgr9j Vg7hL':'receiptStatus','fWil6 qvJ5Z':'receipt','vybk4 NoVxI':'receiptNote','x8ISsk jB2Xa':'scope',
 'GNs2g AAYuH OhJj2 qmy5K Yv3gR Ajh4o':'role','MQRfV':'intro','tygKS':'receiptIntro','ckIeI':'verify','GMLEj d80m2p SDFuq':'scheduleStatus',
}
const ids=Object.fromEntries(Object.entries(aliases).flatMap(([ids,key])=>ids.split(' ').map(id=>[id,key])))
const destinations={'查看邀请':'A02','查看详情':'A02','返回首页':'A01','返回工作台':'A01','返回详情':'A02','返回列表':'A01','进入履约任务':'A03','查看履约协作':'A03','进入下一步':'A03','填写我的资料':'profile','保存草稿':'draft','保存动态草稿':'draft','进入本人任务':'goal','提交任务结果':'submit','查看关联页面':'next'}
export function penScene(platform,code,data,draft,uid){
 const source=layouts[platform][code],base=code==='A10D'?'A10':code, mobile=platform==='mobile',b=artistBoard(base,data,draft,uid)
 const w=data.workspace,a=w.artist,all=data.collab.items||[],mine=all.filter(i=>uid!=null&&i.recipient_id===uid&&i.status!=='draft'),tasks=mine.filter(i=>i.kind==='task'),invite=base==='A02'?b.item:mine.find(i=>i.kind==='invitation'),review=all.find(i=>uid!=null&&i.owner_id===uid&&i.kind==='profile_change')
 const rows=b.panels.flatMap(p=>p.rows),receipt=base==='A04'?rows[0]:null
 const date=invite?.payload?.start||w.projects?.find(p=>p.schedule)?.schedule
 const v={intro:'仅展示本人的资料、已获授权的演出项目与履约任务。',projects:w.projects?.length||0,tasks:tasks.length,assigned:'本人被分派的任务',growth:data.decision.growth?.length?'已核验':'待补齐',invitation:invite?.title||'本人演出邀约',artist:a?.name||'尚未关联艺人资料',binding:a?'已关联':'可自行补充',taskStatus:tasks.length?'查看任务':'暂无记录',profileStatus:review?'查看申请':'暂无记录',version:invite?.version_id?'引用项目版本 #'+invite.version_id:'暂无已引用的邀请版本',task:b.item?.title||'暂无分派给我的任务',note:draft.note||'填写实际处理说明',state:b.item?'当前任务 · 待处理':'当前无可提交任务',receiptTitle:'任务结果与回执',receiptStatus:receipt?receipt[1]:'暂无记录',receipt:receipt?.[0]||'暂无履约回执',receiptNote:receipt?.[2]||'提交真实任务后可查询回执。',scope:'本人资料',role:'艺人 · 本人工作区',receiptIntro:'处理状态以实际回执为准。',verify:'资料待核验，不自动代签或提交。',scheduleStatus:date?'已登记':'待确认'}
 const dynamic={'日期未确认，需协商':date||'档期待确认','按任务约定提交物料':tasks[0]?.payload?.instructions||'暂无分派的演出素材任务','选择本人绑定的授权项目':w.projects?.find(p=>p.id===Number(draft.project))?.name||(w.projects?.length?'在已授权项目中选择':'暂无已分配项目'),'填写本人演出或作品介绍':draft.title||'填写动态标题与正文','核对来源后填写':draft.link||'填写官方链接','请引用当前项目证明材料':draft.proof||'请引用当前项目证明材料','主办方 / 任务验收人':b.item?.owner_name||'待分派','主办方验收；退回后补件再提交。':'提交后由任务验收人处理，退回可补件重提。','艺人 · 当前评分 / 新功能待接入':'艺人 · 已授权资料与待核验来源','点选城市与可演日期':[draft.city,draft.date].filter(Boolean).join(' · ')||'点选城市与可演日期','容量／报价／档期凭证':draft.venue||'容量／报价／档期凭证','巡演／专场／活动':draft.format||'巡演／专场／活动','选择公开艺人与同类项目':data.artists?.find(p=>String(p.id)===String(draft.peer))?.name||'选择公开艺人与同类项目','需求线索及资料来源':w.city_signals?.find(s=>!draft.city||s.city===draft.city)?.source||'暂无记录','真实作品／活动资料':data.decision.records?.find(r=>r.kind==='artist_post'&&a&&r.payload?.artist_id===a.id)?.title||'暂无记录','作品与历史演出证据':data.shows?.find(s=>s.artist_id===Number(draft.peer))?.title||'暂无记录','财务与票务分列':'财务与票务分列'}
 const panelRow=title=>b.panels.find(p=>p.title===title)?.rows[0]
 const work=panelRow('我的作品'),fan=panelRow('粉丝活动与直播'),metric=panelRow('已核验的粉丝与收入资料'),tour=panelRow('巡演登记'),taskRow=panelRow('分派给我的履约任务')
 const opportunity={
  GNURH:'查看发给你的演出邀请、档期与履约任务。',MQRfV:'查看发给你的演出邀请、档期与履约任务。',
  I0Lyce:'本人演出邀请与履约任务',H2cW8g:'本人演出邀请',J4Olq:'本人演出邀请',
  ByC5s:invite?.title||'暂无记录',L4a9tp:invite?.title||'暂无记录',
  If42U:invite?.owner_name||'',BxarH:invite?.owner_name||'',
  axNMl:invite?.payload?.start||'档期待确认',Zt1RZ:invite?.payload?.start||'档期待确认',
  GMLEj:invite?.payload?.start?'邀约登记':'待确认',SDFuq:invite?.payload?.start?'邀约登记':'待确认',
  T2TW3z:'演出素材',A8wSz2:'演出素材',kewq6:tasks[0]?.payload?.instructions||'暂无记录',paLM7:tasks[0]?.payload?.instructions||'暂无记录',
  c4O7J:'分派给我的履约任务',S70zAe:'分派给我的履约任务',ko7Ej:taskRow?.[0]||'暂无记录',YKe6r:taskRow?.[0]||'暂无记录',
  rN3qg:taskRow?.[2]||'',RXBxw:taskRow?.[2]||'',gWw0s:taskRow?.[1]||'',x6IAje:taskRow?.[1]||'',
  CSl3d:[invite?.owner_name,invite?.version_id?'版本 #'+invite.version_id:'',invite?.version_changed?'版本已有更新':''].filter(Boolean).join(' · ')||'暂无记录',
  DfBl8:'进入履约任务',
 }
 const profile={
  wcNgr:a?.name||'暂无记录 · 可自行填写',tBYBP:a?.name||'暂无记录 · 可自行填写',
  uW3Wp:work?.[0]||'暂无记录',IutEQ:work?.[0]||'暂无记录',DRxZG:work?.[2]||'作品由本人发布',
  gvP5T:tour?[tour[0],tour[2]].join(' · '):'暂无记录',UBuqg:tour?[tour[0],tour[2]].join(' · '):'暂无记录',
  SmX2I:metric?.[2]||'暂无已核验来源',i94H7k:metric?.[2]||'暂无已核验来源',
  J6n8u:metric?.[1]||'暂无记录',eCwbm:metric?.[1]||'暂无记录',
  v02lN:fan?'粉丝活动与直播：'+fan[0]:'粉丝活动与直播：暂无记录',y4qBK5:fan?'粉丝活动与直播：'+fan[0]:'粉丝活动与直播：暂无记录',
  I2YsuF:'资料由本人维护；巡演以主办方确认记录为准',ondG7:'资料由本人维护；巡演以主办方确认记录为准',
  vX0zz:a?'申请更正艺人资料':'填写我的资料',dIfn4:a?'申请更正艺人资料':'填写我的资料',
 }
 const scoped=base==='A02'?opportunity:base==='A08'?profile:{}
 const show=n=> n.kind!=='text'?undefined:(scoped[n.id]??(ids[n.id]?String(v[ids[n.id]]??''):dynamic[n.value]??n.value))
 const compactGroups=['当前步骤所需资料','数据结果与处理动作','根据选择获取的资料','角色限定数据','角色表单','提交表单','参数与材料','指标与核验状态','成功回执','处理回执','获取结果与来源','本角色下一步','艺人资料','演出档期','演出素材','本人资料修订','关联演出','履约任务','成长数据']
 function action(n){
  if(n.kind!=='text')return null
  const label=n.value||''
  if(base==='A02'&&['角色限定数据','艺人资料','演出档期','演出素材','本人资料修订'].includes(n.group))return 'detail'
  if(label==='个人关注'&&mobile)return 'hide' // overlapped by the primary CTA in the master
  if(destinations[label])return destinations[label]
  if(label.includes('演出邀约')&&base==='A07')return 'pick:A02'
  if(label.includes('履约任务')&&base==='A07')return 'pick:A03'
  if(label.includes('作品动态')&&base==='A07')return 'pick:A06'
  if(n.group==='三步操作指引'||n.group==='首次使用三步')return 'guide'
  if(n.group==='关联演出')return 'A02'
  if(n.group==='履约任务')return 'A03'
  if(n.group==='成长数据')return 'A06'
  if(n.group==='艺人资料'||n.group==='本人资料修订')return 'profile'
  if(n.group==='角色限定数据'&&['艺人资料','本人资料修订'].includes(label))return 'profile'
  if(compactGroups.includes(n.group))return 'detail'
  return null
 }
 const normalized=source.nodes.map(n=>({...n,text:show(n),act:action(n)})).filter(n=>n.act!=='hide')
 // Enlarge button hit areas to their Pen rectangles (text labels are not hit targets).
 for(const n of normalized.filter(n=>n.kind==='text'&&n.act)){
  const box=normalized.slice().reverse().find(r=>r.kind==='rectangle'&&r.group===n.group&&r.h>=24&&r.h<=50&&r.x<=n.x&&r.y<=n.y&&r.x+r.w>n.x+2&&r.y+r.h>n.y+2)
  if(box){box.act=n.act;box.label=n.text}
 }
 return {...source,nodes:normalized}
}
export function penStyle(n,scene,mobile=false){
 const start=mobile?0:232,top=mobile?0:85,width=mobile?scene.w:scene.w-start-24
 const css=['position:absolute','box-sizing:border-box','left:'+((n.x-start)/width*100)+'%','top:'+(n.y-top)+'px']
 if(n.w)css.push('width:'+(n.w/width*100)+'%')
 else css.push('max-width:'+Math.max(1,Math.min(100,((scene.w-n.x-5)/width*100)))+'%')
 if(n.h)css.push('height:'+n.h+'px')
 if(n.color)css.push('color:'+n.color)
 if(n.bg)css.push('background:'+n.bg)
 if(n.radius)css.push('border-radius:'+n.radius+'px')
 if(n.size)css.push('font-size:'+n.size+'px','line-height:1.4','font-weight:'+n.weight)
 return css.join(';')
}
