import test from 'node:test'
import assert from 'node:assert/strict'
import {assistantRequest} from '../services/assistantRequest.js'
test('WeChat consumes split UTF-8 chunks, exposes only progress and returns the final answer',async()=>{
  let options,handler
  const native={canIUse:()=>true,request:o=>{options=o;return {onChunkReceived:fn=>{handler=fn}}}}
  const platform={getStorageSync:k=>k==='starhub-token'?'one':null}
  const steps=[]
  const {promise}=assistantRequest({project_id:7},s=>steps.push(s),platform,native)
  const bytes=new TextEncoder().encode('data: {"event":"tool","message":"解析报价"}\r\n\r\ndata: {"event":"thought","message":"隐藏"}\n\ndata: {"event":"final","data":{"answer":"完成"}}\n\n')
  for(const byte of bytes)handler({data:Uint8Array.of(byte).buffer})
  options.success({statusCode:200})
  assert.deepEqual(await promise,{answer:'完成'})
  assert.deepEqual(steps,['解析报价'])
})
