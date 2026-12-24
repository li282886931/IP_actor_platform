import {mount,flushPromises} from '@vue/test-utils'
import {it,expect,vi,beforeEach,afterEach} from 'vitest'
import Gov from '../components/GovernmentMobile.uvue'
import layout from '../pen/governmentLayout.json'
import {recordBody,governmentModel} from '../services/government.js'
let wrapper
beforeEach(()=>{global.uni={getStorageSync:k=>({'starhub-user':{id:4,group_code:'Government'},'starhub-token':'t','starhub-tenant':{id:1}}[k]),setStorageSync:vi.fn(),request:o=>o.success({statusCode:200,data:{code:0,data:{projects:[],items:[],records:[]}}}),navigateTo:vi.fn()}})
afterEach(()=>wrapper?.unmount())
it('assigns compatible panel styles to navigation and metrics',async()=>{
  wrapper=mount(Gov,{props:{code:'G01'}});await flushPromises()
  expect(wrapper.get('.gm-steps-panel > .gm-steps').findAll('button')).toHaveLength(6)
  expect(wrapper.findAll('.gm-metric-panel > .gm-metric')).toHaveLength(3)
})
it.each(Object.entries(layout.mobile))('renders the dedicated mobile board %s',async(code,b)=>{wrapper=mount(Gov,{props:{code},global:{stubs:{DataAssistant:{template:'<button class="close" @click="$emit(\'close\')">关闭</button>'}}}});await flushPromises();expect(wrapper.findAll('[data-node]').map(n=>n.attributes('data-node'))).toEqual(b.frames.map(f=>f.id));expect(wrapper.text()).not.toContain('海湾现场');if(code==='G09D'){await wrapper.find('.close').trigger('click');expect(wrapper.find('.close').exists()).toBe(false);expect(wrapper.text()).toContain('统计范围')}})
it('uses only verified consumption for the authorized project and preserves zero',()=>{const w={projects:[{id:5}]},d={records:[{kind:'impact',project_id:4,status:'verified',payload:{visitor_spend:500}},{kind:'impact',project_id:5,status:'pending',payload:{visitor_spend:450}}]};expect(governmentModel(w,{},d,5).spend).toBe('暂无记录');d.records.push({kind:'impact',project_id:5,status:'verified',payload:{visitor_spend:0}});expect(governmentModel(w,{},d,5).spend).toBe('0 元')})
it('writes only supplied amounts and rejects malformed references',()=>{expect(recordBody('impact',{id:8},{city:'昆明',period:'12月',title:'登记',visitor_spend:'0'},'k').payload).toEqual({city:'昆明',period:'12月',visitor_spend:0});expect(()=>recordBody('asset',{id:8},{title:'场馆',evidence_ids:'-2'},'k')).toThrow()})
