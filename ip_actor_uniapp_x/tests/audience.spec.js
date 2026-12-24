import {mount,flushPromises} from '@vue/test-utils'
import {expect,it,vi} from 'vitest'
import Board from '../components/AudienceBoard.uvue'
it('keeps the reservation form and validation inside the mobile Pen scene',async()=>{
 const store=new Map([['starhub-user',{id:5,group_code:'Audience'}],['starhub-tenant',{id:7}],['starhub-token','token']])
 globalThis.uni={getStorageSync:k=>store.get(k),setStorageSync:(k,v)=>store.set(k,v),request:o=>o.success({statusCode:200,data:{code:0,data:{shows:[{id:8,title:'城市现场'}]}}}),navigateTo:vi.fn()}
 const w=mount(Board,{props:{code:'C03'}});await flushPromises()
 await w.findAll('button').find(b=>b.text()==='请填写登记姓名').trigger('tap')
 await w.findAll('button').find(b=>b.text()==='确认预约').trigger('tap')
 expect(w.text()).toContain('有效手机号');expect(uni.navigateTo).not.toHaveBeenCalled();w.unmount()
})
