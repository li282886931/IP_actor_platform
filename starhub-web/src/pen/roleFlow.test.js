import {it,expect} from 'vitest'
import {roleFlow} from '../../../ip_actor_uniapp_x/services/roleFlow'
import manifest from './manifest.json'
it.each([['Brand','BR',6],['Government','G',6],['Artist','A',5],['Investor','I',6],['Audience','C',5]])('all %s actions open an authorized board on both clients',(role,prefix,count)=>{
 for(const client of ['web','mobile']){
  const flow=roleFlow(role,client)
  expect(flow.labels).toHaveLength(count)
  const pages=manifest[client].filter(p=>p.role===prefix).map(p=>p.code)
  for(const target of flow.targets)expect(pages).toContain(target)
  expect(flow.labels.flat()).not.toContain('出保本')
  for(const code of pages)expect(flow.stage(code,'-999')).toBeLessThanOrEqual(count)
 }
})
it('opens brand cooperation goals on entry and shields detail views from obsolete step links',()=>{
 const flow=roleFlow('Brand')
 expect(flow.labels[flow.stage('BR01',2)-1][0]).toBe('合作目标')
 expect(flow.labels[flow.stage('BR09D',2)-1][0]).toBe('候选筛选')
 expect(flow.targets[flow.stage('BR10',99)-1]).toBe('BR10')
})
