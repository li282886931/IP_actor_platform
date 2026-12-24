import test from 'node:test'
import assert from 'node:assert/strict'
import {investorContext,investorService} from '../services/investor.js'
const data={projects:[{id:7,name:'项目',evidences:[{id:4,name:'凭证'}]}],records:[]}
const collab={projects:[{id:7,versions:[{id:2,version_no:1}],current_version_id:2}],members:[{id:3,name:'主办方',group_code:'Organizer'}],items:[]}
function setup(send){const store=new Map([['starhub-token','test'],['starhub-user',{id:1,group_code:'Investor'}],['starhub-tenant',{id:1}]])
 const calls=[],p={getStorageSync:k=>store.get(k),setStorageSync:(k,v)=>store.set(k,v),removeStorageSync:k=>store.delete(k),request:o=>{calls.push(o);const d=send(o,calls.length);if(d===false)o.fail({});else o.success({statusCode:200,data:{code:0,data:d}})}}
 return {svc:investorService(p),ctx:investorContext(data,collab,7),calls,store}}
test('only investor sessions can read investor endpoints and a space change invalidates drafts',async()=>{
 const {svc,store,calls}=setup(()=>({}));svc.store(7,'I09',{note:'材料'});store.set('starhub-tenant',{id:2})
 assert.throws(()=>svc.read(7,'I09'),/空间|切换/);await assert.rejects(svc.load());assert.equal(calls.length,0)
})
test('investment share retry reuses both keys and only clears the draft after confirmation',async()=>{
 const {svc,ctx,calls}=setup((o,n)=>o.url.endsWith('/actions')?n===2?false:{id:11,status:'shared'}:{id:11,revision:1})
 const d={recipient:3,conditions:'请核验'};await assert.rejects(svc.opinion(ctx,d));assert.deepEqual(svc.read(7,'I03'),d)
 await svc.opinion(ctx,d);assert.equal(calls[0].data.request_key,calls[2].data.request_key);assert.equal(calls[1].data.request_key,calls[3].data.request_key)
 assert.deepEqual(svc.read(7,'I03'),{});assert.equal(calls[0].data.version_id,2)
})
test('cash requires finance and project evidence; appending retains existing cashflows, evidence and revision',async()=>{
 const {svc,calls}=setup(()=>({id:1}))
 const ctx=investorContext({...data,records:[{kind:'investment',id:4,project_id:7,revision:2,record_key:'r',payload:{cashflows:[{date:'2026-01-01',amount:-90}],evidence_ids:[1]}}]},collab,7)
 const d={date:'2026-12-01',amount:'110',proof:'4'};await assert.rejects(svc.cash({...ctx,finance:false},d));await assert.rejects(svc.cash(ctx,{...d,proof:'5'}));assert.equal(calls.length,0)
 await svc.cash(ctx,d);assert.equal(calls[0].data.revision,2);assert.deepEqual(calls[0].data.payload.cashflows,[...ctx.flows,{date:d.date,amount:110}]);assert.deepEqual(calls[0].data.payload.evidence_ids,[1,4]);assert.equal(ctx.roi,null)
})
