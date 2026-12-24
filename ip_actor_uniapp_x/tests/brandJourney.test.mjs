import test from 'node:test'
import assert from 'node:assert/strict'
import {filterBrandRights} from '../services/brandJourney.js'
test('brand evidence filters separate the current account’s actions from others and drafts',()=>{
 const right=(id,status,actions=[])=>({id,kind:'rights',status,actions})
 const items=[right(1,'submitted',['approve']),right(2,'submitted'),right(3,'needs_more'),right(4,'accepted'),right(5,'draft',['share']),right(6,'withdrawn',['reply']),{id:7,kind:'brand_demand',status:'submitted',actions:['approve']}]
 const ids=filter=>filterBrandRights(items,filter).map(x=>x.id)
 assert.deepEqual(ids('all'),[1,2,3,4,6])
 assert.deepEqual(ids('mine'),[1])
 assert.deepEqual(ids('supplement'),[3])
 assert.deepEqual(ids('accepted'),[4])
})
