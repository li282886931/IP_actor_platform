import {mount,flushPromises} from '@vue/test-utils'
import {beforeEach,afterEach,it,expect,vi} from 'vitest'
import LoginPanel from '../components/LoginPanel.uvue'
import PenPage from '../components/PenPage.uvue'
import UserCreate from '../components/UserCreate.uvue'
import CollaborationPanel from '../components/CollaborationPanel.uvue'
import DataAssistant from '../components/DataAssistant.uvue'
import ChatPage from '../pages/chat/index.uvue'
let wrapper, store, calls
beforeEach(()=>{
  store=new Map([['starhub-token','valid'],['starhub-user',{id:3,group_code:'B'}],['starhub-tenant',{id:5,name:'授权客户空间'}]])
  calls=[]
  globalThis.uni={getStorageSync:k=>store.get(k),setStorageSync:(k,v)=>store.set(k,v),removeStorageSync:k=>store.delete(k),
    navigateTo:vi.fn(),reLaunch:vi.fn(),showActionSheet:vi.fn(),showModal:vi.fn(),
    request(o){calls.push(o);const data=o.url.endsWith('/auth/captcha')?{captcha_id:'id',captcha_image:'data:image/svg+xml;base64,AA'}:{projects:[]};o.success({statusCode:200,data:{code:0,data}})}}
})
afterEach(()=>{wrapper?.unmount();vi.restoreAllMocks();delete globalThis.uni})
it('chat returns to its permitted caller after a refresh without navigation history',async()=>{
  globalThis.__pageOptions={project_id:'7',return_code:'B02'}
  wrapper=mount(ChatPage);await flushPromises()
  await wrapper.find('.qa-back').trigger('tap')
  expect(uni.reLaunch).toHaveBeenCalledWith({url:'/pages/b02/index'})
  delete globalThis.__pageOptions
})
it('chat rejects a return route owned by another role',async()=>{
  globalThis.__pageOptions={project_id:'7',return_code:'I02'}
  wrapper=mount(ChatPage);await flushPromises()
  await wrapper.find('.qa-back').trigger('tap')
  expect(uni.reLaunch).toHaveBeenCalledWith({url:'/pages/b01/index'})
  delete globalThis.__pageOptions
})
it('homepage matches core prototype copy and resumes account-scoped intent',async()=>{
  store.set('ruiyin:intent:3:5',{artist_name:'真实意向艺人'})
  wrapper=mount(PenPage,{props:{code:'B01'}});await flushPromises()
  expect(wrapper.find('.pen-brand-mark').attributes('src')).toBe('/static/brand/ruiyin.svg')
  expect(wrapper.text()).toContain('这个演出，值得继续吗？')
  expect(wrapper.text()).toContain('真实意向艺人')
  const button=wrapper.findAll('button').find(b=>b.text()==='开始判断');await button.trigger('tap')
  expect(uni.navigateTo).toHaveBeenCalledWith({url:'/pages/b02/index'})
})
it('empty intent shows validation and creates no project',async()=>{
  wrapper=mount(PenPage,{props:{code:'B02'}});await flushPromises()
  const button=wrapper.findAll('button').find(b=>b.text()==='保存意向并看判断');await button.trigger('tap');await flushPromises()
  expect(wrapper.text()).toContain('请至少填写')
  expect(calls.some(o=>o.url.endsWith('/projects') && o.method==='POST')).toBe(false)
})
it('editing an intent persists its scoped draft on every input',async()=>{
  wrapper=mount(PenPage,{props:{code:'B02'}});await flushPromises()
  const input=wrapper.findAll('input').find(i=>i.attributes('placeholder')==='输入名字，或搜索艺人库')
  await input.trigger('input',{detail:{value:'真实艺人'}})
  expect(store.get('ruiyin:intent:3:5').artist_name).toBe('真实艺人')
})
it('unauthorized role page does not request project data',async()=>{
  wrapper=mount(PenPage,{props:{code:'I02'}});await flushPromises()
  expect(wrapper.text()).toContain('缺少当前页面权限')
  expect(calls).toHaveLength(0)
})
it('network failure supplies visible retry and clears it on success',async()=>{
  let fail=true;store.set('ruiyin:project:3:5',7)
  uni.request=o=>{if(fail)o.fail({});else o.success({statusCode:200,data:{code:0,data:[]}})}
  wrapper=mount(PenPage,{props:{code:'B05'}});await flushPromises()
  expect(wrapper.text()).toContain('加载失败，请重试')
  fail=false;await wrapper.findAll('button').find(b=>b.text()==='重试').trigger('tap');await flushPromises()
  expect(wrapper.text()).not.toContain('加载失败，请重试')
  expect(wrapper.text()).toContain('暂无记录')
})
it('login keeps real phone authorization label and requires consent',async()=>{
  store.clear();wrapper=mount(LoginPanel);await flushPromises()
  expect(wrapper.find('.pen-brand-mark').attributes('src')).toBe('/static/brand/ruiyin.svg')
  const button=wrapper.findAll('button').find(b=>b.text()==='手机号快捷登录')
  expect(button.attributes('open-type')).toBe('getPhoneNumber')
  expect(button.attributes('disabled')).toBeDefined()
  expect(wrapper.text()).not.toContain('微信')
})
it('account form rejects missing identity before posting',async()=>{
  wrapper=mount(UserCreate);await flushPromises()
  await wrapper.findAll('button').find(b=>b.text()==='创建账号').trigger('tap');await flushPromises()
  expect(wrapper.text()).toContain('请填写账号、姓名和密码')
  expect(calls.some(o=>o.url.endsWith('/users') && o.method==='POST')).toBe(false)
})
it('role collaboration validates draft before writing',async()=>{
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:{items:[],members:[],projects:[]}}})}
  wrapper=mount(CollaborationPanel,{props:{prefix:'I'}});await flushPromises()
  await wrapper.findAll('button').find(b=>b.text()==='保存协作草稿').trigger('tap');await flushPromises()
  expect(wrapper.text()).toContain('请填写事项标题')
  expect(calls.some(o=>o.method==='POST')).toBe(false)
})
it('assistant never analyzes without a selected project and user question',async()=>{
  wrapper=mount(DataAssistant);await flushPromises()
  await wrapper.find('.qa-send').trigger('tap');await flushPromises()
  expect(calls.some(o=>o.url.endsWith('/agent/harness'))).toBe(false)
})

it('harness displays transcript and routes a confirmed value to the correct project draft',async()=>{
  globalThis.__pageOptions={project_id:'7',return_code:'B02'}
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:{answer:'核验语音',answer_mode:'ai',voice_mode:'multimodal',transcript:'预计人数 1200 人',suggestions:[{field:'expected_attendance',value:1200,evidence:'预计人数 1200 人'}]}}})}
  wrapper=mount(ChatPage);await flushPromises()
  await wrapper.find('textarea').trigger('input',{detail:{value:'使用语音结果'}})
  await wrapper.find('.qa-send').trigger('tap');await flushPromises()
  expect(calls[0].url).toMatch(/\/agent\/harness$/)
  expect(wrapper.text()).toContain('多模态语音分析')
  expect(store.get('ruiyin:finance-7:3:5')).toBeUndefined()
  await wrapper.findAll('button').find(b=>b.text().startsWith('预计人数')).trigger('tap')
  await wrapper.find('.qa-apply-finance').trigger('tap')
  expect(store.get('ruiyin:finance-7:3:5').expected_attendance).toBe('1200')
  expect(store.get('ruiyin:finance-8:3:5')).toBeUndefined()
  expect(uni.reLaunch).toHaveBeenCalledWith({url:'/pages/b02c/index'})
  delete globalThis.__pageOptions
})
it('assistant opens a separate fullscreen route with the selected project',async()=>{
  store.set('ruiyin:project:3:5',7)
  wrapper=mount(PenPage,{props:{code:'B02'}});await flushPromises()
  await wrapper.findAll('button').find(b=>b.text()==='数据助手').trigger('tap')
  expect(uni.navigateTo).toHaveBeenCalledWith({url:'/pages/chat/index?project_id=7&return_code=B02'})
  expect(wrapper.find('.qa-screen').exists()).toBe(false)
})
it('fullscreen assistant returns through its own header and has no workbench tabs',async()=>{
  wrapper=mount(DataAssistant,{props:{projectId:7}});await flushPromises()
  expect(wrapper.find('.qa-screen').exists()).toBe(true)
  expect(wrapper.find('.pen-bottom').exists()).toBe(false)
  await wrapper.find('.qa-back').trigger('tap')
  expect(wrapper.emitted('close')).toHaveLength(1)
})
it('chat cleans answers and restores project-scoped conversation and input',async()=>{
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:{answer:'<think>内部</think>核验来源'}}})}
  wrapper=mount(DataAssistant,{props:{projectId:7}});await flushPromises()
  await wrapper.find('textarea').trigger('input',{detail:{value:'需要核验什么？'}})
  await wrapper.find('.qa-send').trigger('tap');await flushPromises()
  expect(wrapper.text()).toContain('核验来源');expect(wrapper.text()).not.toContain('内部')
  expect(store.get('ruiyin:chat-7:3:5').messages).toHaveLength(2)
  await wrapper.find('textarea').trigger('input',{detail:{value:'下一次问题'}})
  wrapper.unmount();wrapper=mount(DataAssistant,{props:{projectId:7}});await flushPromises()
  expect(wrapper.text()).toContain('核验来源');expect(wrapper.find('textarea').element.value).toBe('下一次问题')
  wrapper.unmount();wrapper=mount(DataAssistant,{props:{projectId:8}});await flushPromises()
  expect(wrapper.text()).not.toContain('核验来源')
})
it('failed chat retains question for retry and prevents duplicate requests',async()=>{
  let sent;uni.request=o=>{calls.push(o);sent=o}
  wrapper=mount(DataAssistant,{props:{projectId:7}});await flushPromises()
  await wrapper.find('textarea').trigger('input',{detail:{value:'真实问题'}})
  await wrapper.find('.qa-send').trigger('tap');await wrapper.find('.qa-send').trigger('tap')
  expect(calls).toHaveLength(1);sent.fail({});await flushPromises()
  expect(wrapper.find('textarea').element.value).toBe('真实问题')
  expect(wrapper.text()).toContain('重试')
  await wrapper.find('.qa-retry').trigger('tap');sent.success({statusCode:200,data:{code:0,data:{answer:'已读取资料'}}});await flushPromises()
  expect(wrapper.text()).toContain('已读取资料');expect(wrapper.find('.qa-error').exists()).toBe(false)
})
it('role collaboration records do not expose unrelated task acceptance controls',async()=>{
  store.set('starhub-user',{id:3,group_code:'G'})
  uni.request=o=>o.success({statusCode:200,data:{code:0,data:{items:[{id:9,title:'补充材料',payload:{},status:'shared'}],members:[],projects:[]}}})
  wrapper=mount(PenPage,{props:{code:'G02'}});await flushPromises()
  expect(wrapper.text()).not.toContain('接收待办')
})
it('pending report response does not claim that five reports are archived',async()=>{
  store.set('ruiyin:project:3:5',7)
  uni.request=o=>o.success({statusCode:200,data:{code:0,data:o.url.endsWith('/analyze')?{result:{report_suite:{status:'pending'}}}:{sources:[]}}})
  wrapper=mount(PenPage,{props:{code:'B12'}});await flushPromises()
  await wrapper.findAll('button').find(b=>b.text()==='读取资料并生成报告').trigger('tap');await flushPromises()
  expect(wrapper.text()).toContain('请刷新查看各文件状态')
  expect(wrapper.text()).not.toContain('五份报告已归档')
})
