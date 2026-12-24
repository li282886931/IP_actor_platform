import test from 'node:test'
import assert from 'node:assert/strict'
import {artistBoard,artistCommand,loadArtistBoard,titles} from '../services/artistBoards.js'
const data={workspace:{artist:null,projects:[]},collab:{items:[],members:[]},decision:{},artists:[],shows:[]}
for(const code of Object.keys(titles))test(code+' supports an unbound account with no projects',()=>{
 const board=artistBoard(code,data,{},7);assert.ok(board.panels.length);assert.ok(!board.actions.some(a=>['submit','publish','reply'].includes(a.action)))
})
test('opportunities use received invitations and assigned tasks even without an artist binding',()=>{
 const invite={id:1,kind:'invitation',recipient_id:7,status:'shared',title:'演出邀约',project_id:4,owner_name:'主办方',version_id:5,version_changed:true,actions:['reply','start'],payload:{purpose:'确认合作',start:'2027-01-10T09:00:00+08:00',end:'2027-01-10T12:00:00+08:00'}}
 const task={id:2,kind:'task',recipient_id:7,status:'in_progress',title:'提交名单',actions:['submit'],payload:{due_date:'2027-01-09',evidence_ids:[12]}}
 const scoped={...data,collab:{items:[invite,task,{...task,recipient_id:8,title:'他人任务'},{...invite,status:'draft',title:'尚未发送'}],projects:[{id:4,name:'杭州演出'}]}}
 const b=artistBoard('A02',scoped,{},7)
 assert.deepEqual(b.fields[0].opts,[['1','演出邀约']])
 assert.deepEqual(b.actions.map(a=>a.action),['reply'])
 assert.deepEqual(b.panels[0].rows.find(r=>r[0]==='项目'),['项目','杭州演出','版本 #5 · 已有更新'])
 assert.deepEqual(b.panels[1].rows,[['提交名单','截止：2027-01-09','执行中 · 材料 #12']])
 assert.deepEqual(artistBoard('A02',scoped,{item:'99',note:'旧草稿'},7).actions,[])
 assert.deepEqual(artistBoard('A03',scoped,{},7).actions.map(a=>a.action),['submit'])
})
test('profile separates own works and fan activities and only shows metrics with verified evidence',()=>{
 const record=(kind,title,payload,extra={})=>({kind,title,payload:{artist_id:4,...payload},...extra})
 const metrics=record('artist_metrics','核验统计',{city:'杭州',fan_count:0,artist_fee:120,evidence_ids:[9]},{project_id:2,status:'verified'})
 const b=artistBoard('A08',{...data,workspace:{artist:{id:4,name:'本人'},projects:[{id:2,name:'未定档项目'}]},
   collab:{items:[{kind:'profile_change',owner_id:7,status:'shared',title:'资料更正'},{kind:'profile_change',owner_id:8,title:'他人资料'}]},
   decision:{projects:[{id:2,evidences:[{id:9,name:'授权台账',status:'verified'},{id:10,name:'未核验台账',status:'pending'}]}],records:[
     record('artist_post','发布作品',{post_type:'work',content:'作品介绍'}),record('artist_post','粉丝见面会',{post_type:'support',content:'活动详情'}),
     record('artist_post','他人作品',{artist_id:99,post_type:'work'}),metrics,{...metrics,payload:{...metrics.payload,city:'未核验城市',evidence_ids:[10]}}]}},{},7)
 const rows=title=>b.panels.find(p=>p.title===title).rows
 assert.deepEqual(rows('我的作品').map(r=>r[0]),['发布作品'])
 assert.deepEqual(rows('粉丝活动与直播').map(r=>r[0]),['粉丝见面会'])
 assert.deepEqual(rows('我的资料核验记录').map(r=>r.slice(0,2)),[['资料更正','待管理员核验']])
 assert.equal(rows('巡演登记')[0][2],'档期待确认')
 assert.deepEqual(rows('已核验的粉丝与收入资料'),[['杭州','粉丝 0 人 · 演出费 120 元','来源：授权台账 · 仅本人可见']])
})
test('only assigned submitted tasks appear in receipts and evidence uses true server actions',()=>{
 const items=[{id:7,kind:'task',title:'待验收',recipient_id:8,status:'submitted',actions:[]},{id:8,kind:'task',title:'本人回执',recipient_id:7,status:'accepted',actions:[]}]
 const b=artistBoard('A04',{...data,collab:{items}}, {},7)
 assert.equal(b.panels[0].rows.length,1);assert.equal(b.panels[0].rows[0][0],'本人回执')
 assert.throws(()=>artistCommand('submit',items[0],{note:'实际记录'},'key'))
 const task={id:2,actions:['submit'],revision:3}
 assert.throws(()=>artistCommand('submit',task,{note:'实际记录',proof:'0'},'key'))
 assert.deepEqual(artistCommand('submit',task,{note:'完成',proof:'3，3,5'},'key')[1].payload.evidence_ids,[3,5])
})
test('publishing needs actual content and a web URL, saving a draft makes no server write',async()=>{
 const paths=[];await loadArtistBoard('A06',async path=>{paths.push(path);return {}})
 assert.deepEqual(paths,['/workspaces/artist','/collaboration','/decision/workspace'])
 assert.throws(()=>artistCommand('publish',null,{title:'作品',content:'简介',link:'javascript:1'},'key'))
 const [path,body]=artistCommand('publish',null,{title:'作品',content:'简介',link:'https://example.org/work'},'key')
 assert.equal(path,'/decision/records');assert.equal(body.record_key,body.request_key)
})
