import test from 'node:test'
import assert from 'node:assert/strict'
import {favoriteName,focusInitial,focusWrite,preferenceLayout,preferenceScore,slotWrite} from '../services/preferences.js'

test('uses the same fields for current and legacy account codes',()=>{
  for(const [older,newer] of [['B','Organizer'],['G','Government'],['C','Audience']]){
    assert.deepEqual(preferenceLayout({group_code:older}),preferenceLayout({group_code:newer}))
  }
  assert.deepEqual(preferenceLayout({group_code:'Artist'}).fields,[])
  assert.deepEqual(preferenceLayout({group_code:'Brand'}).fields,['goals','cities'])
  assert.equal(preferenceLayout({group_code:'root'}),null)
})
test('saving or resetting visible fields carries forward hidden settings and the revision',()=>{
  const layout=preferenceLayout({group_code:'Brand'})
  const focus={cities:['成都'],goals:['互动'],risk_levels:['high'],genres:['摇滚']}
  const data={focus,personal:[{type:'focus',revision:4,payload:focus}]}
  assert.deepEqual(focusInitial(layout,data),{cities:'成都',goals:['互动']})
  assert.deepEqual(focusWrite(layout,data,{cities:'北京、上海，北京',goals:['转化']}),
    {type:'focus',record_key:'default',revision:4,payload:{cities:['北京','上海'],goals:['转化'],risk_levels:['high'],genres:['摇滚']}})
  assert.deepEqual(focusWrite(layout,data,{},true).payload,{risk_levels:['high'],genres:['摇滚']})
  assert.equal(focusWrite(layout,{focus:{goals:['曝光']}},{},true).remove,true)
  assert.equal(preferenceScore('BR',focus,{city:'成都',goal:'互动',risk_level:'high'}),6)
  assert.equal(preferenceScore('I',focus,{city:'成都',goal:'互动',risk_level:'high'}),5)
})
test('keeps the selected time zone and rejects reversed or incomplete periods',()=>{
  const input={start_date:'2027-01-06',start_time:'09:00',end_date:'2027-01-06',end_time:'11:00',note:'排练'}
  assert.deepEqual(slotWrite(input,'same-slot'),{type:'availability',record_key:'same-slot',payload:{
    start:new Date('2027-01-06T09:00').toISOString(),
    end:new Date('2027-01-06T11:00').toISOString(),note:'排练',
  }})
  assert.throws(()=>slotWrite({...input,end_time:'08:00'},'x'),/结束时间须晚于/)
  assert.throws(()=>slotWrite({...input,start_date:''},'x'),/有效时段/)
  assert.equal(favoriteName({payload:{target_type:'show',target_id:'7'}},{shows:[{id:7,title:'已收藏演出'}]}),'已收藏演出')
})
