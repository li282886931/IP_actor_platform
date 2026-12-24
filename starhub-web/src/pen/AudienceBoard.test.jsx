import {it,expect,vi} from 'vitest'
import {render,screen,fireEvent} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import AudienceBoard from './AudienceBoard'
import {command,emptyData,audienceRoute,audienceScene,filterShows,titles} from '../../../ip_actor_uniapp_x/services/audience'
vi.mock('../api',()=>({default:{get:vi.fn(async()=>({data:{data:{shows:[{id:3,title:'山海音乐节',city:'上海'}]}}}))}}))
it('resolves old paths and renders all real design nodes without ticket claims',()=>{
 for(const k of Object.keys(titles))for(const p of ['web','mobile'])expect(audienceScene(p,k,emptyData(),{}).id).toBeTruthy()
 expect(audienceRoute('/show/37')).toBe('C02');expect(audienceRoute('/collaboration')).toBe('C08')
 expect(audienceRoute('/workbench/B01')).toBeUndefined()
 expect(audienceScene('web','C04',emptyData(),{}).nodes.some(n=>n.text==='预约登记成功')).toBe(false)
})
it('binds real filters, validates reservation and only publishes a footprint on opt-in',()=>{
 const d={...emptyData(),shows:[{id:9,title:'公开演出',city:'北京',date:'2026-12-30'}]}
 expect(filterShows(d,{city:'上海'})).toEqual([]);expect(filterShows(d,{month:'2026-12'})).toHaveLength(1)
 expect(()=>command('reserve',d,{phone:'123'},'k')).toThrow('有效手机号')
 expect(command('reserve',d,{name:'甲',phone:'13800000000'},'k')).toEqual(['/shows/9/order',{name:'甲',phone:'13800000000'}])
 expect(command('checkin',d,{date:'2026-01-01',content:'现场记录'},'k')[1].payload.public).toBe(false)
 expect(command('plan',d,{year:2027},'key')[1].payload.show_ids).toEqual([9])
})
it('opens the registration form inside the audience board and keeps failed input',async()=>{
 render(<MemoryRouter><AudienceBoard code="C03" scope="test-3"/></MemoryRouter>)
 fireEvent.click(await screen.findByText('请填写登记姓名'))
 fireEvent.change(screen.getByLabelText('登记姓名'),{target:{value:'测试用户'}})
 fireEvent.click(screen.getByRole('dialog').querySelector('.au-actions button'))
 expect(await screen.findByRole('status')).toHaveTextContent('有效手机号')
 expect(screen.getByLabelText('登记姓名')).toHaveValue('测试用户')
})
