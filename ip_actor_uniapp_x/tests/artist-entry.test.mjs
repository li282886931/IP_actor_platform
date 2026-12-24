import test from 'node:test'
import assert from 'node:assert/strict'
import {applyPayload,cardPayload,entryCode,filterOpenings,steps} from '../services/artistEntry.js'

test('the five-step card allows skipped works but validates required fields',()=>{
  assert.ok(steps.every(([code])=>entryCode.test(code)))
  assert.deepEqual(cardPayload({name:' 阿南 ',city:'成都',format:'独唱'}),{name:'阿南',city:'成都',format:'独唱',work_url:null})
  assert.throws(()=>cardPayload({name:'阿南',city:'',format:'独唱'}),/常驻城市/)
  assert.throws(()=>cardPayload({name:'阿南',city:'成都',format:'独唱',work_url:'javascript:x'}),/网页链接/)
})
test('shows only matching live recruitment and needs explicit consent for sending',()=>{
  const deadline_at='2027-02-12T09:00:00+08:00', starts_at='2027-02-19T09:00:00+08:00'
  const row={id:5,city:'成都',formats:['独唱'],newcomers:true,open:true,deadline_at,starts_at}
  assert.deepEqual(filterOpenings([row,{...row,id:6,open:false}],{city:'成都',format:'独唱',date:'2027-02-19',newcomers:true}),[row])
  assert.throws(()=>applyPayload({revision:3},{available:'周末',reason:'独唱'}),/确认资料用途/)
  assert.deepEqual(applyPayload({revision:3},{available:'周末',reason:'独唱',consent:true}),
    {card_revision:3,available:'周末',reason:'独唱',share_work:false,consent:true})
})
