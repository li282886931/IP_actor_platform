import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {openingPayload,openingActions,reviewPayload} from '../services/artistEntry.js'
import {brandMatchDraft,brandMatchDraftKey} from '../services/brand.js'
import {pagePath} from '../services/request.js'

test('B41 is registered with its own workflow and accepts real future dates',()=>{
  const config=JSON.parse(readFileSync(new URL('../pages.json',import.meta.url),'utf8'))
  const page=pagePath('B41').slice(1)
  assert.ok(config.pages.some(row=>row.path===page))
  assert.match(readFileSync(new URL('../'+page+'.uvue',import.meta.url),'utf8'),/<RecruitmentBoard/)
  const start={project_id:'3',title:'招募',host:'主办方',city:'北京',source_url:'https://example.org/call',formats:['独唱'],starts_at:'2035-10-04 19:00',deadline_at:'2035-10-01 20:00'}
  assert.equal(openingPayload(start,0).project_id,3)
  assert.throws(()=>openingPayload({...start,deadline_at:start.starts_at},0),/投递截止/)
  assert.equal(openingActions('paused')[0][0],'resume')
  assert.deepEqual(openingActions('closed'),[])
  assert.throws(()=>reviewPayload('invited',1),/邀请说明/)
})

test('brand match drafts only retain preferences and use a separate key per account and space',()=>{
  const saved=brandMatchDraft({goals:['城市触达','未定义目标'],audience:{age:' 18—25 '},filters:{budget:0},score:99,project_id:7})
  assert.deepEqual(saved.goals,['城市触达'])
  assert.equal(saved.audience.age,'18—25')
  assert.equal(saved.filters.budget,'0')
  assert.equal(saved.score,undefined)
  assert.notEqual(brandMatchDraftKey(2,3),brandMatchDraftKey(2,4))
})
