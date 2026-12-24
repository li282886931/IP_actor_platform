import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { canVisit, category, queryFor, cleanText, displayRows, validateIntent, financePayload, draftKey, reportFilePath } from '../services/domain.js'
import { API_BASE, request, session, saveSession, readDraft, saveDraft, pagePath, selectProjectDraft, startIntent } from '../services/request.js'
import { makeWorkflow } from '../services/workflow.js'
import { userPayload, sourceRows } from '../services/domain.js'
import { collaborationBody } from '../services/collaboration.js'
import { runtime } from '../services/platform.js'
const manifest=JSON.parse(fs.readFileSync(new URL('../pen/manifest.json',import.meta.url)))
function platform() {
  const store=new Map([['starhub-token','account-one'],['starhub-user',{id:4,group_code:'Organizer'}],['starhub-tenant',{id:2}]])
  return {getStorageSync:k=>store.get(k),setStorageSync:(k,v)=>store.set(k,v),removeStorageSync:k=>store.delete(k),reLaunch:()=>{},requests:[],
    request(options){this.requests.push(options);options.success({statusCode:200,data:{code:0,data:[]}})}}
}
test('old sessions keep their original workspace after the role rename',()=>{
  for (const [old,code] of [['B','Organizer'],['G','Government'],['C','Audience']]) {
    const p=platform()
    p.setStorageSync('starhub-user',{id:4,group_code:old})
    const user=session(p).user
    assert.equal(user.group_code,code)
    assert.equal(canVisit({role:old},user),true)
  }
})
test('admin responses and legacy admin sessions never provide miniapp credentials',()=>{
  for(const admin of [{account:'root',group_code:'Organizer'},{account:'another',group_code:'root'},{can_manage_users:true}]){
    const p=platform()
    const user={id:1,...admin}
    assert.throws(()=>saveSession({token:'admin',user,current_tenant:{id:2}},p),/Web/)
    p.setStorageSync('starhub-token','old');p.setStorageSync('starhub-user',user);p.setStorageSync('starhub-tenant',{id:2})
    assert.deepEqual(session(p),{token:'',user:null,tenant:null})
    assert.equal(p.getStorageSync('starhub-token'),undefined)
  }
})
test('unique pen pages all have registered uni-app x wrappers and case-safe routes',()=>{
  assert.equal(manifest.web.length,160);assert.equal(manifest.mobile.length,171)
  const pages=JSON.parse(fs.readFileSync(new URL('../pages.json',import.meta.url))).pages
  assert.equal(new Set(pages.map(p=>p.path.toLowerCase())).size,manifest.mobile.length+3)
  assert.ok(pages.find(p=>p.path==='pages/share/index')?.style.enableShareTimeline)
  assert.equal(pages.find(p=>p.path==='pages/chat/index').style.navigationStyle,'custom')
  assert.equal(pages.find(p=>p.path==='pages/preferences/index').style.navigationBarTitleText,'个人关注')
  for(const screen of manifest.mobile) {
    assert.ok(fs.existsSync(new URL('../pages/'+screen.path+'/index.uvue',import.meta.url)))
    assert.equal(pagePath(screen.code),'/pages/'+screen.path+'/index')
  }
})
test('each pen route enforces role ownership including administrator and unknown page',()=>{
  for(const screen of [...manifest.web,...manifest.mobile]) {
    const groups={B:'Organizer',I:'Investor',BR:'Brand',G:'Government',A:'Artist',C:'Audience',AD:'root',X:'Organizer',H:'Organizer'}
    assert.ok(canVisit(screen,{group_code:groups[screen.role]}),screen.code)
    if(!['X','C'].includes(screen.role))assert.equal(canVisit(screen,{group_code:'Audience'}),false)
    assert.equal(typeof category(screen),'string')
  }
  assert.equal(canVisit(undefined,{group_code:'Organizer'}),false)
})
test('queries require project selection and never use unscoped ticket orders',()=>{
  assert.equal(queryFor({code:'B40',title:'报告',role:'B'},0),null)
  assert.equal(queryFor({code:'B33',title:'实时销售',role:'B'},12),'/miniapp/screens/S64?project_id=12')
  assert.equal(queryFor({code:'C12',title:'本人订单',role:'C'},12),'/collaboration')
  assert.equal(category({code:'B02c',title:'成本与资金',role:'B'}),'finance')
})
test('missing finance stays missing; real zero costs remain zero',()=>{
  assert.throws(()=>financePayload({},2),/补齐/)
  const p=Object.fromEntries(['expected_attendance','avg_ticket_price','artist_fee','venue_cost','marketing_cost','production_cost'].map(k=>[k,0]))
  assert.equal(financePayload(p,2).artist_fee,0)
  assert.throws(()=>financePayload({...p,avg_ticket_price:-1},2),/非负整数/)
})
test('minimal intent accepted, fields and cleaned text do not fabricate conclusions',()=>{
  assert.throws(()=>validateIntent({}),/至少/)
  assert.equal(validateIntent({city:'昆明'}).name,'昆明')
  assert.equal(cleanText('<think>内部</think>依据<reasoning_content>内部</reasoning_content>'),'依据')
  assert.deepEqual(displayRows(null),[])
})
test('session and draft persist independently for each account and tenant',()=>{
  const p=platform();saveDraft({city:'杭州'},p);assert.equal(readDraft(p).city,'杭州')
  p.setStorageSync('starhub-tenant',{id:3});assert.equal(readDraft(p).city,'')
  assert.notEqual(draftKey({id:1},{id:2}),draftKey({id:2},{id:2}))
  assert.throws(()=>saveSession({token:'x'},p),/不完整/)
})
test('selected project restores its own intent and starting another clears selection without deleting projects',()=>{
  const p=platform()
  selectProjectDraft({id:7,name:'杭州项目',city:'杭州'},p);saveDraft({city:'杭州',description:'当地资料'},p)
  assert.equal(selectProjectDraft({id:8,name:'宁波项目',city:'宁波'},p).city,'宁波')
  assert.equal(readDraft(p).description,undefined)
  assert.equal(selectProjectDraft({id:7,city:'杭州'},p).description,'当地资料')
  p.setStorageSync('ruiyin:submitted-intent:4:2',{id:7})
  startIntent(p)
  assert.equal(p.getStorageSync('ruiyin:project:4:2'),0)
  assert.equal(p.getStorageSync('ruiyin:submitted-intent:4:2'),undefined)
  assert.equal(p.getStorageSync('ruiyin:intent-7:4:2').description,'当地资料')
  p.setStorageSync('starhub-tenant',{id:3})
  assert.equal(selectProjectDraft({id:7,city:'深圳'},p).city,'深圳')
})
test('finance API and saved versions expose actual neutral revenue profit and zero costs',()=>{
  const finance={breakeven_attendance:12,total_cost:0,scenarios:{neutral:{revenue:1200,profit:0}}}
  for(const row of [finance,{finance_result:finance}]){
    const fields=displayRows([row])[0].fields
    assert.ok(fields.some(f=>f.label==='收入' && f.value==='1200'))
    assert.ok(fields.some(f=>f.label==='利润' && f.value==='0'))
    assert.ok(fields.some(f=>f.label==='总成本' && f.value==='0'))
  }
  assert.deepEqual(displayRows([{finance_result:null}])[0].fields,[])
})
test('request unwraps envelope and sends current token and tenant to production',async()=>{
  const p=platform();assert.deepEqual(await request('/projects','GET',undefined,p),[])
  assert.equal(p.requests[0].url,API_BASE+'/projects')
  assert.equal(p.requests[0].header.Authorization,'Bearer account-one')
  assert.equal(p.requests[0].header['X-Tenant-Id'],'2')
})
test('late response after tenant change is rejected before data is exposed',async()=>{
  const p=platform();let sent;p.request=o=>{sent=o}
  const pending=request('/projects','GET',undefined,p);p.setStorageSync('starhub-tenant',{id:8})
  sent.success({statusCode:200,data:{code:0,data:[{name:'旧空间'}]}})
  await assert.rejects(pending,/空间已切换/)
})
test('request failure keeps useful permission and expiry messages',async()=>{
  const p=platform();p.request=o=>o.success({statusCode:403,data:{detail:'Forbidden'}})
  await assert.rejects(request('/projects','GET',undefined,p),/缺少/)
  p.request=o=>o.success({statusCode:401,data:{}})
  await assert.rejects(request('/projects','GET',undefined,p),/登录已失效/)
  assert.equal(session(p).token,'')
})
test('intent double submit and resumed same intent reuse confirmed project',async()=>{
  const p=platform();let sent;p.request=o=>{p.requests.push(o);sent=o}
  const f=makeWorkflow(p), first=f.createIntent({city:'杭州'})
  assert.equal(await f.createIntent({city:'杭州'}),null)
  sent.success({statusCode:200,data:{code:0,data:{id:9,name:'杭州'}}});await first
  assert.equal((await makeWorkflow(p).createIntent({city:'杭州'})).id,9)
  assert.equal(p.requests.length,1)
})
test('saving an existing intent writes its project version and never creates a duplicate project',async()=>{
  const p=platform();selectProjectDraft({id:7,city:'杭州'},p)
  p.request=o=>{p.requests.push(o);o.success({statusCode:200,data:{code:0,data:{id:42,project_id:7}}})}
  const result=await makeWorkflow(p).createIntent({name:'演出',city:'宁波'})
  assert.equal(p.requests[0].url,API_BASE+'/projects/7/versions')
  assert.equal(result.id,7);assert.equal(result.current_version_id,42)
  await makeWorkflow(p).createIntent({name:'演出',city:'宁波'})
  assert.equal(p.requests.length,1)
  startIntent(p);await makeWorkflow(p).createIntent({city:'深圳'})
  assert.equal(p.requests[1].url,API_BASE+'/projects')
})
test('report downloads validate IDs and approved file keys',()=>{
  assert.throws(()=>reportFilePath(0,3,'R01'),/选择/)
  assert.throws(()=>reportFilePath(2,3,'../secret'),/编号/)
  assert.equal(reportFilePath(2,3,'R02',true),'/projects/2/report-suites/3/download?file=R02&preview=true')
})
test('account creation validates optional artist binding',()=>{
  assert.throws(()=>userPayload({}),/填写/)
  const fields={account:'editor',name:'负责人',password:'secret-value',group_code:'Organizer'}
  assert.equal(userPayload(fields).group_code,'Organizer')
  assert.throws(()=>userPayload({...fields,phone:'123'}),/手机号/)
  assert.equal(userPayload({...fields,group_code:'Artist'}).artist_id,undefined)
  assert.throws(()=>userPayload({...fields,group_code:'Artist',artist_id:-1}),/有效/)
  assert.equal(userPayload({...fields,artist_id:7}).artist_id,undefined)
  assert.equal(userPayload({...fields,group_code:'Artist',artist_id:7}).artist_id,7)
})
test('version rows expose saved finance snapshot and reject malformed collections',()=>{
  assert.deepEqual(displayRows({items:{}}),[])
  assert.ok(displayRows([{version_no:2,finance_snapshot:{profit:125}}])[0].fields.some(f=>f.label==='利润' && f.value==='125'))
})
test('data context keeps real excerpts and source dates visible',()=>{
  const rows=sourceRows({sources:[{source_id:1,source_name:'官方公告',excerpts:[{record_id:3,content:'演出时间待核验',source_url:'https://example.org',published_at:'2026-12-20'}]}]})
  assert.equal(rows.length,2)
  assert.ok(rows[1].fields.some(f=>f.label==='来源链接'))
  assert.equal(queryFor({code:'G02',title:'审批待办',role:'G'},0),'/collaboration')
})
test('collaboration uses authorized recipients and saved versions',()=>{
  const ctx={members:[{id:5,group_code:'Organizer'}],projects:[{id:2,versions:[{id:8}],current_version_id:8}]}, user={id:3}
  const form={kind:'investment',title:'投资意见',project_id:2,recipient_id:5,version_id:8,conditions:'需核验资金'}
  assert.equal(collaborationBody('I',form,ctx,user).version_id,8)
  assert.throws(()=>collaborationBody('G',form,ctx,user),/权限/)
  assert.throws(()=>collaborationBody('I',{...form,recipient_id:999},ctx,user),/处理人/)
  assert.throws(()=>collaborationBody('I',{...form,version_id:999},ctx,user),/真实测算版本/)
})
test('platform adapter forwards explicit APIs without capturing an empty global object',()=>{
  const calls=[]
  globalThis.uni={getStorageSync:key=>key==='starhub-token'?'session-token':'',setStorageSync:(key,value)=>calls.push([key,value]),navigateTo:options=>calls.push(options)}
  try {assert.equal(session().token,'session-token');runtime.setStorageSync('draft',{city:'昆明'});runtime.navigateTo({url:'/pages/b02/index'});assert.deepEqual(calls,[['draft',{city:'昆明'}],{url:'/pages/b02/index'}])}
  finally {delete globalThis.uni}
})
