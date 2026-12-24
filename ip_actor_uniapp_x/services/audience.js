import layouts from '../pen/audienceLayout.json'
export const titles=Object.fromEntries(Object.entries(layouts.web).map(([k,v])=>[k,v.title]))
export const steps=['C07','C10','C02','C09','C03','C12','C14','C06']
export const links={C01:['C10','C07','C08','C11'],C02:['C03','C06','C01'],C03:['C02'],C04:['C08','C01'],C06:['C11','C14'],C07:['C10','C02'],C08:['C12','C13'],C09:['C10','C11'],C10:['C02','C11','C12'],C11:['C06','C02','C12'],C12:['C08','C13'],C13:['C08'],C14:['C11']}
export function audienceRoute(path){
 path=path.replace(/\/+$/,'')||'/'
 if(/^\/show\/\d+$/.test(path))return 'C02'
 const code=path.split('/')[2]
 if(path==='/workbench/'+code && Object.hasOwn(titles,code))return code
 return ({'/':'C01','/collaboration':'C08','/audience/reservations':'C08','/audience/discover':'C10','/audience/demand':'C07','/artist':'C09','/audience/plan':'C11','/preferences':'C09'})[path]
}
export const emptyData=()=>({shows:[],orders:[],plans:[],visits:[],alerts:[],favorites:[],artists:[]})
export async function loadAudience(get){
 const [workspace,decision,collab,artists]=await Promise.all(['/workspaces/audience','/decision/workspace','/collaboration','/artists'].map(get))
 return {shows:workspace.shows||[],orders:workspace.reservations||[],plans:(decision.records||[]).filter(r=>r.kind==='wishlist'),visits:(decision.records||[]).filter(r=>r.kind==='checkin'),alerts:decision.reminders||[],favorites:(collab.personal||[]).filter(r=>r.type==='favorite'),artists:Array.isArray(artists)?artists:[]}
}
export const currentShow=(d,f)=>f.show?d.shows.find(x=>String(x.id)===String(f.show)):d.shows[0]
export const filterShows=(d,f)=>d.shows.filter(s=>(!f.city||s.city?.includes(f.city))&&(!f.month||s.date?.startsWith(f.month))&&(!f.interest||[s.title,s.description,s.type].join(' ').includes(f.interest))&&[s.title,s.artist_name,s.city].join(' ').toLowerCase().includes((f.query||'').toLowerCase())).sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'))
const directs={'查看演出':'C10','返回首页':'C01','返回工作台':'C01','个人关注':'C09','查看公开演出':'C10','返回列表':'C11','查看我的预约':'C08','返回详情':'C02','进入下一步':'C03','预约登记':'C03','确认预约':'edit','保存观演计划':'edit','查看关联页面':'links','保存草稿':'save'}
export function audienceScene(platform,code,d,f){
 const source=layouts[platform][code],base=code.replace(/D$/,''),m=platform==='mobile',show=currentShow(d,f),order=d.orders.find(o=>o.id===f.receipt&&o.status==='registered'), onPlan=d.plans.some(p=>p.payload.show_ids.includes(show?.id))
 const subs={'$show':show?.title||'暂无记录','$year':f.year||new Date().getFullYear(),'以正式公告为准':[show?.city,show?.date].filter(Boolean).join(' · ')||'待公布','待公布':show?.venue||'待公布','可加入个人心愿清单':onPlan?'已加入观演计划':'可加入个人心愿清单','请填写登记姓名':f.name||'请填写登记姓名','请填写登记所需联系方式':f.phone?f.phone.slice(0,3)+'****'+f.phone.slice(-4):'请填写登记所需联系方式','仅展示公开资料与本人记录':'公开资料与本人记录'}
 const nodes=source.nodes.map(n=>{
  let text=subs[n.v]??n.v,act=directs[n.v]||'',g=n.g
  if(code==='C04'&&!order){if(/预约登记成功|提交成功|已登记本人预约/.test(n.v))text=n.v.includes('后')?'提交后可查询本人回执':n.v==='提交成功'?'暂无记录':'预约登记回执'}
  if(code==='C01'){if(g==='公开演出'&&n.v==='1')text=d.shows.length;if(g==='我的预约'&&n.v==='暂无记录')text=d.orders.length||'暂无记录';if(g==='年度计划'&&n.v==='待添加')text=d.plans.length||'待添加'}
  if(n.k==='text'&&!act){
   if(/^[✓□]/.test(n.v)){const v=n.v.replace(/^[✓□]\s*/,'');text=(v===f.interest?'✓ ':'□ ')+v;act='interest:'+v}
   else if(g==='三步操作指引'||g==='首次使用三步') {act='guide';if(f.fold)text=n.v==='1'?'展开三步指引':''}
   else if(g==='我的预约')act='C08';else if(g==='公开演出')act='C10';else if(g==='年度计划')act='C06'
   else if(['角色限定数据','本角色下一步','演出名称','城市与时间'].includes(g))act=base==='C01'?'C02':'edit'
   else if(g==='票务核心页入口'||n.v.startsWith('下一步：'))act='links'
   else if(g && !/边界|提示|回执|下一步/.test(g))act='edit'
  }
  if(base==='C10'&&/^艺人／城市／日期／票价来源/.test(n.v))text=filterShows(d,f)[0]?.title||'暂无记录'
  if(base==='C11'&&/^已核验日期映射计划/.test(n.v))text=d.plans[0]?.title||'暂无记录'
  if(base==='C10'&&n.v.startsWith('城市选择'))text=[f.city,f.month].filter(Boolean).join(' · ')||text
  if(n.v==='从真实演出目录选择')text=show?.title||'暂无记录'
  const width=m?390:1104
  const style={position:'absolute',boxSizing:'border-box',left:((n.x-(m?0:232))/width*100)+'%',top:(n.y-(m?0:85))+'px',...(n.w?{width:n.w/width*100+'%'}:{}),...(n.h?{height:n.h+'px'}:{}),...(n.r?{borderRadius:n.r+'px'}:{}),...(n.k==='text'?{color:n.fill,fontSize:n.size+'px',lineHeight:'1.4',fontWeight:n.weight||'400'}:{background:n.fill})}
  return {...n,text:String(text),act,style}
 }).filter(n=>!(m&&base==='C01'&&n.v==='个人关注'))
 for(const n of nodes.filter(n=>n.k==='text'&&directs[n.v])){
 const box=nodes.slice().reverse().find(r=>r.k==='rectangle'&&r.g===n.g&&r.h>=24&&r.h<=50&&r.x<=n.x&&r.y<=n.y&&r.x+r.w>n.x&&r.y+r.h>n.y)
 if(box){box.act=n.act;box.label=n.text}}
 return {...source,nodes}
}
export function detailModel(base,d,f){
 const show=currentShow(d,f), opts=d.shows.map(s=>[String(s.id),s.title]), sel=['show','演出','select',opts],fields=[],rows=[],buttons=[]
 const add=(v,label,action)=>rows.push({v:v||'暂无记录',label,action})
 const action=(label,act)=>buttons.push({label,act})
 if(['C01','C02','C03','C06','C09','C12','C14'].includes(base))fields.push(sel)
 if(['C01','C02','C12','C08','C13','C14'].includes(base))add(show?.title,[show?.city,show?.date,show?.venue].filter(Boolean).join(' · '))
 if(base==='C03'){fields.push(['name','登记姓名','text'],['phone','联系方式','tel']);action('确认预约','reserve')}
 if(base==='C02'){action('确认预约登记','C03');action('加入年度计划','C06')}
 if(['C10','C07'].includes(base)){
 fields.push(['city','城市','text'],['month','计划月份','month'],['query','演出或艺人','search'],['interest','兴趣','select',[['','全部'],...['流行','摇滚','音乐节'].map(x=>[x,x])]])
 filterShows(d,f).forEach(s=>add(s.title,[s.city,s.date,s.price].filter(Boolean).join(' · '),'show:'+s.id))
 }
 if(base==='C06'){fields.push(['year','计划年份','number'],['note','心愿说明','text']);action('保存观演计划','plan');action('记录观演足迹','C14')}
 if(['C09','C10'].includes(base)){
 if(base==='C09')fields.push(['query','查询艺人','search'])
 fields.push(['artist','关注艺人','select',[['','请选择艺人'],...d.artists.filter(a=>!f.query||a.name.includes(f.query)).map(a=>[String(a.id),a.name])]])
 action('关注艺人','favorite');if(base==='C09'){fields.push(['city','关注城市','text']);action('关注城市','city')}
 if(show)action('收藏演出','collect')
 }
 if(['C09','C08'].includes(base))d.favorites.forEach(r=>{const p=r.payload;add((p.target_type==='artist'?d.artists.find(a=>String(a.id)===p.target_id)?.name:p.target_type==='show'?d.shows.find(s=>String(s.id)===p.target_id)?.title:p.target_id)||'关注对象','取消关注','remove:'+r.id)})
 if(['C08','C04','C12','C13'].includes(base)){d.orders.forEach(o=>add(o.show?.title,'本人预约 · '+(o.status==='cancelled'?'已取消 · 恢复':'已登记 · 取消'), 'order:'+o.id));add('官方订单：暂无记录','预约不代表购票、扣款或核销。未获官方授权不能执行退改或展示票码。')}
 if(base==='C11'){fields.push(['city','城市','text'],['month','月份','month']);for(const p of d.plans)for(const id of p.payload.show_ids){const s=d.shows.find(s=>s.id===id);if(s&&(!f.city||s.city?.includes(f.city))&&(!f.month||s.date?.startsWith(f.month)))add(s.title,[s.date||'日期待确认','取消计划'].join(' · '),'unplan:'+p.id+':'+id)}
 d.alerts.forEach(r=>add(r.title,r.date+' · 站内提醒'));action('添加观演计划','C06')}
 if(base==='C14'){fields.push(['date','实际观演日期','date'],['content','现场分享文案','text'],['public','公开确认','select',[['','仅本人可见'],['yes','同意公开这条足迹']]]);add(f.content||'填写文案后预览','分享预览 · 不含订单、票码或位置');action('确认保存足迹','checkin');d.visits.forEach(v=>add(v.title,v.payload.attended_at+' · '+(v.payload.public?'已公开':'仅本人可见')))}
 return {fields,rows,buttons}
}
export function command(act,d,f,key){
 const show=currentShow(d,f),today=new Date().toLocaleDateString('sv-SE'),bad=s=>{throw new Error(s)}
 if(act==='reserve'){if(!show||!f.name?.trim()||!/^1\d{10}$/.test(f.phone||''))bad('请选择演出，填写登记姓名和有效手机号。');if(d.orders.some(o=>o.show_id===show.id&&o.status==='cancelled'))bad('此预约已取消，请到我的预约恢复登记。');return ['/shows/'+show.id+'/order',{name:f.name.trim(),phone:f.phone}]}
 if(act.startsWith('order:')){const o=d.orders.find(o=>o.id===Number(act.split(':')[1]));if(!o)bad('未找到本人预约');return ['/collaboration/reservations',{request_key:key,order_id:o.id,action:o.status==='cancelled'?'restore':'cancel'}]}
 if(['favorite','collect','city'].includes(act)||act.startsWith('remove:')){const type={favorite:'artist',collect:'show',city:'city'}[act],target=String((type==='show'?show?.id:type==='city'?f.city?.trim():f.artist)||''),r=d.favorites.find(r=>act==='remove:'+r.id);if(!r&&(!target||!type))bad('请先选择要关注的对象。');if(!r&&d.favorites.some(r=>r.record_key===type+':'+target))bad('已经关注该对象。')
 return ['/collaboration/personal',{type:'favorite',request_key:key,...(r?{record_key:r.record_key,revision:r.revision,remove:true}:{payload:{target_type:type,target_id:target}})}]}
 if(act==='plan'||act.startsWith('unplan:')){
 const y=Number(f.year||new Date().getFullYear()),p=act==='plan'?d.plans.find(r=>r.payload.year===y):d.plans.find(r=>r.id===Number(act.split(':')[1]))
 if(act==='plan'&&(!show||!Number.isInteger(y)||y<2020||y>2100))bad('请选择演出并填写有效计划年份。')
 if(act!=='plan'&&!p)bad('计划不存在。')
 const ids=p?.payload.show_ids||[],year=p?.payload.year||y
 return ['/decision/records',{kind:'wishlist',request_key:key,record_key:p?.record_key||'audience-year-'+year,...(p?{revision:p.revision}:{}),title:year+' 年观演计划',payload:{year,show_ids:act==='plan'?[...new Set([...ids,show.id])]:ids.filter(i=>i!==Number(act.split(':')[2])),note:f.note||p?.payload.note||''}}]}
 if(act==='checkin'){if(!show||!/^\d{4}-\d{2}-\d{2}$/.test(f.date||'')||f.date>today||!f.content?.trim())bad('请选择演出并填写实际观演日期和分享文案。')
 return ['/decision/records',{kind:'checkin',request_key:key,record_key:key,title:show.title,payload:{show_id:show.id,attended_at:f.date,content:f.content.trim(),public:f.public==='yes'}}]}
 bad('未知操作')
}
