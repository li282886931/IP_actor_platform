import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mobileFlow,mobileFlowStep,resolveFlowStep,withFlowStep} from '../services/projectFlow.js'

test('miniapp workflow restores the correct step from each page and related routes',()=>{
  assert.deepEqual(mobileFlow.map(mobileFlowStep),[1,2,3,4,5,6,7,8])
  assert.deepEqual(['B04D','B32','B36','B39F1'].map(mobileFlowStep),[2,6,7,8])
  assert.equal(mobileFlowStep('BR02'),0)
})
test('shared destinations use explicit steps without changing project context',()=>{
  assert.equal(resolveFlowStep(['risk','risk'],'risk','2',1),2)
  assert.equal(resolveFlowStep(['risk','event'],'risk','2',1),1)
  assert.equal(withFlowStep('/risk?project=6&step=1',2),'/risk?project=6&step=2')
})
