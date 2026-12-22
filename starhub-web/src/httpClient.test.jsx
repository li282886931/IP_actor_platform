import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import { writeFileSync } from 'node:fs'
import { createApiClient, REQUEST_TIMEOUT, LONG_REQUEST_TIMEOUT } from './httpClient'
import * as core from './api'
import * as decisions from './decisionApi'
import * as collaboration from './collaborationApi'
import * as surveys from './surveyApi'

const observations=[]
const clients=[core.default,collaboration.collaborationClient,surveys.surveyManagerClient,surveys.surveyPublicClient]
const originalAdapters=clients.map(c=>c.defaults.adapter)
beforeEach(()=>{localStorage.clear();vi.restoreAllMocks()})
afterEach(()=>{clients.forEach((c,i)=>{c.defaults.adapter=originalAdapters[i]});localStorage.clear();vi.restoreAllMocks()})
afterAll(()=>{if(process.env.API_AUDIT_OUTPUT)writeFileSync(process.env.API_AUDIT_OUTPUT,JSON.stringify(observations,null,2))})
const success=config=>({data:{code:0,data:{items:[]}},status:200,headers:{},config})
const setSession=(token='session-a',tenant=7)=>{localStorage.setItem('starhub-token',token);localStorage.setItem('starhub-tenant',JSON.stringify({id:tenant}));localStorage.setItem('starhub-user','{"id":2}');localStorage.setItem('starhub-login','true')}
const samples={
  searchArtist:['艺人'],listShows:['北京'],getShowRecommendations:[''],getAudienceDemand:[{city:'北京'}],listConnectorDefinitions:[{source_kind:'api'}],listEvidences:[7,8],
  generateFeasibilityReport:[7,{}],generateReferenceDecisionReport:[7],createProjectVersion:[7,{}],
  calculateDecisionScenarios:[7,{}],
  decisionMutation:['cities',{city:'北京'},'audit-key'],collaborationMutation:['personal',{type:'focus'},'audit-key'],getCollaborationHistory:['items/7'],
  listSurveySubmissions:[7,{}],getSurveyStats:[7,{}],exportSurvey:[7,{format:'xlsx'}],invalidateSurveySubmission:[7,8,{status:'invalid'}],
  supplementMutation:[7,'assess',{config_id:8},'audit-key'],getPublicSurvey:['public-token'],identifySurveyPhone:['public-token',{}],createSurveyPhoneChallenge:['public-token',{}],verifySurveyPhone:['public-token',{}],submitSurvey:['public-token',{}],getSurveyReceipt:['public-token',{}],
}
const entries=Object.entries({...core,...decisions,...collaboration,...surveys}).filter(([name,value])=>typeof value==='function'&&!['generateAIStream','default','collaborationClient','surveyManagerClient','surveyPublicClient'].includes(name))
it.each(entries)('dispatches %s with the current account and space or explicit anonymous access',async(name,call)=>{
  let recorded
  clients.forEach(client=>{client.defaults.adapter=async config=>{recorded=config;return success(config)}})
  const args=samples[name]||(/^(create|calculate|generate|register|agentChat|submitAudienceDemand)/.test(name)?[{}]:[7,{}])
  for(const [token,tenant] of [['session-a',7],['session-b',9]]) {
    setSession(token,tenant);await call(...args)
    expect(recorded,name).toBeDefined()
    const anonymous=/^\/(auth|public)\//.test(recorded.url)
    expect(recorded.headers.Authorization).toBe(anonymous?undefined:`Bearer ${token}`)
    expect(recorded.headers['X-Tenant-Id']).toBe(anonymous?undefined:String(tenant))
    if(token==='session-a')observations.push({name,url:recorded.url,method:recorded.method,anonymous,timeout:recorded.timeout})
  }
})

it.each([['main',core.default],['collaboration',collaboration.collaborationClient],['survey manager',surveys.surveyManagerClient]])('clears only the expired account for the %s client',async(_,client)=>{
  setSession()
  client.defaults.adapter=config=>Promise.reject({config,response:{status:401,data:{detail:'Invalid session token'}}})
  await expect(client.get('/protected')).rejects.toMatchObject({message:'登录已失效，请重新登录。'})
  expect(localStorage.getItem('starhub-token')).toBeNull()
  expect(localStorage.getItem('starhub-user')).toBeNull()
})
it('ignores late failures after switching customer spaces with the same token',async()=>{
  const client=createApiClient();setSession()
  let reject,started
  const ready=new Promise(resolve=>{started=resolve})
  client.defaults.adapter=config=>new Promise((_,r)=>{reject=()=>r({config,response:{status:401}});started()})
  const pending=client.get('/projects');const check=expect(pending).rejects.toMatchObject({response:{status:401}})
  await ready;localStorage.setItem('starhub-tenant','{"id":9}');reject();await check
  expect(localStorage.getItem('starhub-token')).toBe('session-a')
})
it('does not transmit private defaults or clear login on an anonymous survey error',async()=>{
  const client=createApiClient({anonymous:true});setSession()
  client.defaults.headers.common.Authorization='Bearer private-default';client.defaults.headers.common['X-Tenant-Id']='7'
  client.defaults.adapter=config=>{expect(config.headers.Authorization).toBeUndefined();expect(config.headers['X-Tenant-Id']).toBeUndefined();return Promise.reject({config,response:{status:401}})}
  await expect(client.get('/public/surveys/token')).rejects.toMatchObject({response:{status:401}})
  expect(localStorage.getItem('starhub-token')).toBe('session-a')
})
it('keeps valid login on permissions or service failures and translates validation arrays',async()=>{
  const client=createApiClient();setSession()
  for(const [status,message] of [[403,'当前账号没有执行此操作的权限，请联系管理员。'],[422,'提交信息不完整，请检查必填项。'],[429,'操作频繁，请稍后重试。'],[500,'请求失败，请重试。']]) {
    client.defaults.adapter=config=>Promise.reject({config,response:{status,data:{detail:[{msg:'Field required'}]}}})
    await expect(client.get('/projects')).rejects.toMatchObject({message})
    expect(localStorage.getItem('starhub-token')).toBe('session-a')
  }
})
it('preserves valid envelopes and rejects business errors or missing payloads instead of empty results',async()=>{
  const client=createApiClient();setSession()
  for(const data of [[],{},null]) {client.defaults.adapter=async config=>({...success(config),data:{code:0,data}});expect((await client.get('/projects')).data).toEqual({code:0,data})}
  client.defaults.adapter=async config=>({...success(config),data:{code:3,message:'资料读取失败'}})
  await expect(client.get('/projects')).rejects.toMatchObject({code:'BUSINESS_ERROR',message:'资料读取失败'})
  client.defaults.adapter=async config=>({...success(config),data:{code:0,message:'成功'}})
  await expect(client.get('/projects')).rejects.toMatchObject({code:'INVALID_RESPONSE',message:'返回数据不完整，请重试。'})
})
it('uses bounded read timeouts and retains long-running task and export timeouts',async()=>{
  const client=createApiClient();setSession();const seen=[]
  client.defaults.adapter=async config=>{seen.push(config.timeout);return success(config)}
  await client.get('/projects');await client.post('/projects/7/reference-decision-report');await client.post('/agent/chat',{}, {timeout:450000});await client.get('/surveys/7/export',{responseType:'blob'})
  expect(seen).toEqual([REQUEST_TIMEOUT,LONG_REQUEST_TIMEOUT,450000,LONG_REQUEST_TIMEOUT])
})
