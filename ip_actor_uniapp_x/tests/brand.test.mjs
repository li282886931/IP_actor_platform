import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brandLinks, brandCandidates, brandRecords, sponsorshipPayload, filterBrandCandidates, rightsChecklist, rightsProgress } from '../services/brand.js'
import { actionBody } from '../services/collaboration.js'

test('brand navigation, candidate filtering and records stay in the selected project', () => {
  assert.equal(new Set(brandLinks.map(([code])=>code)).size, 9)
  assert.deepEqual(brandCandidates([{city:'上海'},{city:'曲靖'}], ' 曲靖 '), [{city:'曲靖'}])
  const row = {project_id:3, kind:'sponsorship'}
  assert.deepEqual(brandRecords([row,{...row,project_id:2},{...row,kind:'brand_match'}],3,'sponsorship'), [row])
})

test('valuation preserves zero, omits missing actual sales and submits evidence for acceptance', () => {
  const payload=sponsorshipPayload({cash_investment:'100',in_kind_investment:'0',evidence_ids:'2，2,3'})
  assert.equal(payload.cash_investment,100)
  assert.equal(payload.in_kind_investment,0)
  assert.equal('actual_sales_profit' in payload,false)
  assert.deepEqual(actionBody({actions:['approve'],revision:2},'approve','',{evidence_ids:payload.evidence_ids}),
    {action:'approve',revision:2,note:'',payload:{evidence_ids:[2,3]}})
  assert.throws(()=>sponsorshipPayload({in_kind_investment:'-1'}),/非负/)
})

test('brand candidate filters require a real quote and a matching right on the same item', () => {
  const actual={id:1,schedule:'2027-01-10',rights:[{rights_type:'现场',amount:0}]}
  const separate={id:2,schedule:'2027-01-11',rights:[{rights_type:'现场',amount:500},{rights_type:'内容',amount:0}]}
  const missing={id:3,schedule:'2027-01-12',rights:[{rights_type:'现场',amount:null}]}
  const outside={...actual,id:4,schedule:'2027-02-01'}
  assert.deepEqual(filterBrandCandidates([actual,separate,missing,outside],'',
    {budget:'0',type:'现场',start:'2027-01-01',end:'2027-01-31'}),[actual])
})

test('delivery checklist and review preserve recorded units and reject incomplete rows', () => {
  assert.deepEqual(rightsChecklist([{name:' 联合海报 ',placement:'主屏',quantity:'2',frequency:'3',delivery_date:'2027-01-01'}]),
    [{name:'联合海报',placement:'主屏',quantity:2,frequency:3,delivery_date:'2027-01-01'}])
  assert.throws(()=>rightsChecklist([{name:'缺交付日期',quantity:1,frequency:1}]),/交付日期/)
  assert.equal(rightsProgress([{status:'submitted'},{status:'accepted'}]).accepted,1)
  const result=sponsorshipPayload({settlement_recommendation:'补交',review_summary:' 缺正式验收 '})
  assert.equal(result.settlement_recommendation,'补交')
  assert.equal(result.review_summary,'缺正式验收')
})
