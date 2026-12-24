import {mount,flushPromises} from '@vue/test-utils'
import {beforeEach,afterEach,it,expect,vi} from 'vitest'
import LoginPanel from '../components/LoginPanel.uvue'
import PenPage from '../components/PenPage.uvue'
import BrandMobileBoard from '../components/BrandMobileBoard.uvue'
import BrandPanel from '../components/BrandPanel.uvue'
import brandLayout from '../pen/brandLayout.json'
import UserCreate from '../components/UserCreate.uvue'
import CollaborationPanel from '../components/CollaborationPanel.uvue'
import DataAssistant from '../components/DataAssistant.uvue'
import ChatPage from '../pages/chat/index.uvue'
import ArtistEntry from '../components/ArtistEntry.uvue'
import PreferencesPage from '../pages/preferences/index.uvue'
import SharePage from '../pages/share/index.uvue'
import InvestorMobile from '../components/InvestorMobile.uvue'
import {investorNames} from '../services/investor.js'
let wrapper, store, calls
beforeEach(()=>{
  globalThis.__onShowCallbacks=[]
  store=new Map([['starhub-token','valid'],['starhub-user',{id:3,group_code:'Organizer'}],['starhub-tenant',{id:5,name:'授权客户空间'}]])
  calls=[]
  globalThis.uni={getStorageSync:k=>store.get(k),setStorageSync:(k,v)=>store.set(k,v),removeStorageSync:k=>store.delete(k),
    navigateTo:vi.fn(),reLaunch:vi.fn(),showActionSheet:vi.fn(),showModal:vi.fn(),
    request(o){calls.push(o);const data=o.url.endsWith('/auth/captcha')?{captcha_id:'id',captcha_image:'data:image/svg+xml;base64,AA'}:{projects:[]};o.success({statusCode:200,data:{code:0,data}})}}
})
afterEach(()=>{wrapper?.unmount();vi.restoreAllMocks();delete globalThis.uni;delete globalThis.__onShowCallbacks})
it('continues the mobile artist card draft and skips the optional work link',async()=>{
  store.set('starhub-user',{id:3,group_code:'Artist'})
  store.set('ruiyin:artist-entry:3:5',{name:'阿南',city:'成都',format:'独唱',resume:'A12c'})
  uni.redirectTo=vi.fn()
  wrapper=mount(ArtistEntry,{props:{code:'A12c'}});await flushPromises()
  expect(wrapper.text()).toContain('第 4 步 / 共 5 步')
  await wrapper.findAll('button').find(b=>b.text()==='跳过，先完成名片').trigger('tap')
  expect(uni.redirectTo).toHaveBeenCalledWith({url:'/pages/a12d/index'})
  expect(store.get('ruiyin:artist-entry:3:5')).toMatchObject({name:'阿南',resume:'A12d',work_url:''})
})
it('opens the Pen growth screen and omits the retired preference link',async()=>{
  store.set('starhub-user',{id:3,group_code:'Artist'})
  wrapper=mount(PenPage,{props:{code:'A01'}});await flushPromises()
  await wrapper.get('.ap-mobile-role').trigger('tap')
  const entry=wrapper.get('.ap-growth-entry')
  expect(entry.text()).toBe('动态与成长')
  expect(entry.get('image').attributes('src')).toBe('/static/icons/artist-growth.svg')
  await entry.trigger('tap')
  expect(uni.navigateTo).toHaveBeenLastCalledWith({url:'/pages/a06/index'})
  await wrapper.get('.ap-mobile-role').trigger('tap')
  expect(wrapper.findAll('button').some(b=>b.text()==='个人关注')).toBe(false)
})
it('saves H5 brand goals and cities while preserving legacy hidden values',async()=>{
  store.set('starhub-user',{id:3,group_code:'Brand'})
  const focus={goals:['曝光'],cities:['成都'],risk_levels:['high']}
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:{focus,personal:[{type:'focus',revision:3,payload:focus}]}}})}
  wrapper=mount(PreferencesPage);await flushPromises()
  expect(wrapper.text()).toContain('品牌合作偏好')
  expect(wrapper.text()).not.toContain('关注风险级别')
  expect(wrapper.text()).not.toContain('登记档期')
  await wrapper.get('input').trigger('input',{detail:{value:'北京、上海'}})
  await wrapper.findAll('button').find(b=>b.text()==='转化').trigger('tap')
  await wrapper.findAll('button').find(b=>b.text()==='保存关注设置').trigger('tap')
  await flushPromises()
  expect(wrapper.text()).toContain('关注设置已保存')
  expect(calls.find(o=>o.method==='POST').data).toMatchObject({type:'focus',record_key:'default',revision:3,
    payload:{cities:['北京','上海'],goals:['曝光','转化'],risk_levels:['high']}})
})
it('redirects a direct artist preference URL without loading the retired form',async()=>{
  store.set('starhub-user',{id:3,group_code:'Artist'})
  uni.redirectTo=vi.fn()
  wrapper=mount(PreferencesPage);await flushPromises()
  expect(uni.redirectTo).toHaveBeenCalledWith({url:'/pages/a02/index'})
  expect(wrapper.text()).not.toContain('个人档期登记')
  expect(calls).toHaveLength(0)
})
it.each(Object.keys(brandLayout.mobile))('renders brand mobile panels without the old workbench for %s',async code=>{
  store.set('starhub-user',{id:3,group_code:'Brand'})
  wrapper=mount(PenPage,{props:{code},global:{stubs:{BrandPanel:true}}});await flushPromises()
  expect(wrapper.findComponent(BrandMobileBoard).exists()).toBe(true)
  expect(wrapper.find('.pen-workspace').exists()).toBe(false)
  expect(wrapper.get('.bpm').attributes('data-pen-node')).toBe(brandLayout.mobile[code].id)
  expect(wrapper.findAll('[data-node]').length).toBe(brandLayout.mobile[code].frames.length)
  expect(wrapper.findAll('.bpm-steps-panel > .bpm-steps')).toHaveLength(wrapper.findAll('.bpm-steps').length)
})
it('opens the brand receipt directly from the home shortcuts',async()=>{
  store.set('starhub-user',{id:3,group_code:'Brand'})
  wrapper=mount(BrandMobileBoard,{props:{code:'BR01'}});await flushPromises()
  await wrapper.findAll('.bpm-shortcuts button').find(b=>b.text().includes('跟进需求')).trigger('tap')
  expect(uni.navigateTo).toHaveBeenLastCalledWith({url:'/pages/br04/index'})
})
it('submits a discovery-only brand interest without opening the formal demand page',async()=>{
  store.set('starhub-user',{id:3,group_code:'Brand'})
  let submitted=false
  uni.request=o=>{
    calls.push(o)
    if(o.url.endsWith('/collaboration/brand-interests'))submitted=true
    o.success({statusCode:200,data:{code:0,data:{
      projects:[],discovery:[{id:21,name:'云南开放候选',city:'昆明',rights_types:['内容']}],
      interests:submitted?[{id:1,project_id:21,status:'pending'}]:[],
    }}})
  }
  wrapper=mount(BrandPanel,{props:{code:'BR02'}});await flushPromises()
  expect(wrapper.text()).toContain('云南开放候选')
  expect(wrapper.text()).not.toContain('填写合作需求')
  await wrapper.findAll('button').find(b=>b.text()==='提交合作意向').trigger('tap')
  await wrapper.get('textarea').setValue('想了解权益')
  await wrapper.findAll('button').find(b=>b.text()==='确认提交意向').trigger('tap')
  await flushPromises()
  expect(calls.find(o=>o.method==='POST').data).toMatchObject({project_id:21,note:'想了解权益'})
  expect(wrapper.text()).toContain('合作意向已提交，待审核')
  expect(uni.navigateTo).not.toHaveBeenCalled()
})
it.each(Object.keys(investorNames))('renders the authorized H5 investor board %s without made-up records',async code=>{
  store.set('starhub-user',{id:3,group_code:'Investor'})
  wrapper=mount(InvestorMobile,{props:{code}});await flushPromises()
  expect(wrapper.get('.ivm-title').text()).toBe(investorNames[code])
  expect(calls.map(c=>new URL(c.url).pathname)).toEqual(['/api/decision/workspace','/api/collaboration'])
  expect(wrapper.text()).toContain('暂无记录')
  expect(wrapper.findComponent(DataAssistant).exists()).toBe(code==='I09D')
  if(code==='I07a')expect(wrapper.get('.ivm-primary').attributes('disabled')).toBeDefined()
})
it('does not load investor data for a different role',async()=>{
  wrapper=mount(InvestorMobile,{props:{code:'I01'}});await flushPromises()
  expect(wrapper.text()).toContain('缺少资方访问权限');expect(calls).toHaveLength(0)
})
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
it('expands authorized project activity and opens a selected project without an all-pages menu',async()=>{
  uni.request=o=>o.success({statusCode:200,data:{code:0,data:{projects:[
    {id:7,name:'现场项目',stage:'initiation',status:'draft'},
    {id:8,name:'已结项目',stage:'review',status:'completed'},
  ]}}})
  wrapper=mount(PenPage,{props:{code:'B11'}});await flushPromises()
  expect(wrapper.text()).not.toContain('全部页面')
  await wrapper.find('.pen-activity-trigger').trigger('tap')
  expect(wrapper.get('.pen-activity-icon').attributes('src')).toBe('/static/icons/activity-speaker.svg')
  expect(wrapper.find('.pen-activity-body').text()).toContain('已结项目')
  const button=wrapper.findAll('.pen-activity-body button').find(item=>item.text()==='现场项目')
  await button.trigger('tap')
  expect(store.get('ruiyin:project:3:5')).toBe(7)
  expect(uni.navigateTo).toHaveBeenCalledWith({url:'/pages/b12/index'})
})
it('B11 resumes a saved intent without rendering B01 or replacing the draft implicitly',async()=>{
  const saved={artist_name:'已保存艺人',city:'宁波'}
  store.set('ruiyin:intent:3:5',saved)
  wrapper=mount(PenPage,{props:{code:'B11'}});await flushPromises()
  expect(wrapper.get('.pen-title').text()).toBe('从上次停下的地方继续')
  expect(wrapper.find('.pen-home-start').exists()).toBe(false)
  expect(wrapper.get('.pen-home-resume-featured').text()).toContain('已保存艺人')
  await wrapper.get('.pen-home-resume-featured button').trigger('tap')
  expect(uni.navigateTo).toHaveBeenCalledWith({url:'/pages/b02d/index'})
  await wrapper.findAll('button').find(button=>button.text()==='开始另一个意向').trigger('tap')
  uni.showModal.mock.calls[0][0].success({confirm:false})
  expect(store.get('ruiyin:intent:3:5')).toEqual(saved)
})
it('B02 supplements the same local draft on B02D without opening chat or writing a project',async()=>{
  wrapper=mount(PenPage,{props:{code:'B02'}});await flushPromises()
  expect(wrapper.find('textarea').exists()).toBe(false)
  await wrapper.findAll('button').find(button=>button.text().startsWith('补充描述')).trigger('tap')
  expect(uni.navigateTo).toHaveBeenCalledWith({url:'/pages/b02-d/index'})
  wrapper.unmount();uni.navigateTo.mockClear()
  wrapper=mount(PenPage,{props:{code:'B02D'}});await flushPromises()
  expect(uni.navigateTo).not.toHaveBeenCalled()
  expect(wrapper.get('.pen-title').text()).toBe('用自己的话补充')
  await wrapper.get('textarea').trigger('input',{detail:{value:'需要核对场馆与档期'}})
  await wrapper.get('.pen-action-bar .pen-primary').trigger('tap')
  expect(store.get('ruiyin:intent:3:5').description).toBe('需要核对场馆与档期')
  expect(uni.navigateTo).toHaveBeenCalledWith({url:'/pages/b02/index'})
  expect(calls.some(o=>o.method==='POST')).toBe(false)
})
it('B03 binds venue selection to the intent draft and does not infer sellable seats or quote',async()=>{
  store.set('ruiyin:project:3:5',7)
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:{items:[
    {id:'venue-19',title:'已授权场馆',context:{venue_id:19,city:'宁波',capacity:500,quote:null,source:'场馆登记'}},
  ]}}})}
  wrapper=mount(PenPage,{props:{code:'B03'}});await flushPromises()
  expect(calls[0].url).toMatch(/\/miniapp\/screens\/S24\?project_id=7$/)
  expect(wrapper.findAll('.pen-project-step')).toHaveLength(8)
  await wrapper.findAll('button').find(button=>button.text()==='选用并回填').trigger('tap')
  expect(wrapper.get('.pen-venue-selected').text()).toContain('已授权场馆')
  expect(wrapper.get('.pen-venue-selected').text()).toContain('场馆登记')
  expect(wrapper.findAll('.pen-venue-field').map(field=>field.text())).toEqual([
    '场馆已授权场馆','可售座位待核验 · 场馆容量 500 人','场租与档期未取得核验资料，保留空白',
  ])
  expect(store.get('ruiyin:intent:3:5')).toMatchObject({venue_id:19,city:'宁波',venue_capacity:500,venue_cost:''})
  await wrapper.get('.pen-action-bar .pen-primary').trigger('tap')
  expect(uni.navigateTo).toHaveBeenCalledWith({url:'/pages/b02/index'})
  expect(calls.some(o=>o.method==='POST')).toBe(false)
})
it('B04 displays only saved calculations and never calls gross revenue net ticket revenue',async()=>{
  store.set('ruiyin:project:3:5',7)
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:[
    {version_no:1,finance_result:{breakeven_attendance:300,scenarios:{neutral:{attendance:500,revenue:1500,profit:0}}}},
  ]}})}
  wrapper=mount(PenPage,{props:{code:'B04'}});await flushPromises()
  expect(wrapper.get('.pen-scenario-summary').text()).toContain('保本人数300')
  expect(wrapper.findAll('.pen-venue-field').map(field=>field.text())).toEqual([
    '压力情景暂无测算结果','基准情景人数 500 · 收入 1500 元 · 盈亏 0 元','乐观情景暂无测算结果',
  ])
  expect(wrapper.find('.pen-input').exists()).toBe(false)
  await wrapper.get('.pen-action-bar .pen-secondary').trigger('tap')
  expect(wrapper.findAll('.pen-input')).toHaveLength(6)
})
it('B12 shows actual read progress and retry, keeping the saved intent intact',async()=>{
  store.set('ruiyin:project:3:5',7);store.set('ruiyin:intent:3:5',{artist_name:'已保存艺人'})
  let pending
  uni.request=o=>{pending=o}
  wrapper=mount(PenPage,{props:{code:'B12a'}});await flushPromises()
  expect(wrapper.text()).toContain('正在整理已有资料')
  pending.fail({});await flushPromises()
  expect(wrapper.text()).toContain('无法读取资料')
  await wrapper.findAll('button').find(button=>button.text()==='重试').trigger('tap')
  pending.success({statusCode:200,data:{code:0,data:{summary:'有来源的判断'}}});await flushPromises()
  expect(wrapper.text()).toContain('有来源的判断')
  expect(store.get('ruiyin:intent:3:5').artist_name).toBe('已保存艺人')
})
it('B13 saves the local intent before showing the persisted draft view',async()=>{
  store.set('ruiyin:intent:3:5',{city:'宁波'})
  wrapper=mount(PenPage,{props:{code:'B13'}});await flushPromises()
  await wrapper.findAll('button').find(button=>button.text()==='去暂存').trigger('tap')
  expect(uni.navigateTo).toHaveBeenCalledWith({url:'/pages/b13a/index'})
  expect(store.get('ruiyin:intent:3:5')).toEqual({city:'宁波'})
  expect(calls.some(o=>o.method==='POST')).toBe(false)
})
it('permission board does not read workspace data or allow chat',async()=>{
  wrapper=mount(PenPage,{props:{code:'X01'}});await flushPromises()
  expect(wrapper.text()).toContain('缺少当前页面权限')
  expect(wrapper.find('.pen-assistant-tab').exists()).toBe(false)
  expect(calls).toHaveLength(0)
})
it('project tab opens immediately, shares the workspace request, and opens the selected project once',async()=>{
  let respond
  uni.request=o=>{calls.push(o);respond=o.success}
  wrapper=mount(PenPage,{props:{code:'B01'}})
  const tab=wrapper.get('.pen-project-tab')
  await tab.trigger('tap');await tab.trigger('tap')
  expect(wrapper.get('.pen-project-sheet').text()).toContain('正在加载项目')
  expect(calls).toHaveLength(1)
  respond({statusCode:200,data:{code:0,data:{projects:[{id:7,name:'已授权项目'}]}}})
  await flushPromises()
  const option=wrapper.get('.pen-project-option')
  expect(option.text()).toBe('已授权项目')
  await option.trigger('tap')
  expect(wrapper.find('.pen-project-sheet').exists()).toBe(false)
  expect(store.get('ruiyin:project:3:5')).toBe(7)
  expect(uni.navigateTo).toHaveBeenCalledTimes(1)
  expect(uni.navigateTo).toHaveBeenCalledWith({url:'/pages/b12/index'})
})
it('empty intent shows validation and creates no project',async()=>{
  wrapper=mount(PenPage,{props:{code:'B02'}});await flushPromises()
  const button=wrapper.findAll('button').find(b=>b.text()==='保存意向并看判断');await button.trigger('tap');await flushPromises()
  expect(wrapper.text()).toContain('请至少填写')
  expect(calls.some(o=>o.url.endsWith('/projects') && o.method==='POST')).toBe(false)
})
it('returning from a supplement refreshes the existing intent page without duplicate initial requests',async()=>{
  store.set('ruiyin:intent:3:5',{artist_name:'原艺人'})
  wrapper=mount(PenPage,{props:{code:'B02'}});await flushPromises()
  expect(calls).toHaveLength(1)
  store.set('ruiyin:intent:3:5',{artist_name:'补充后的艺人',city:'宁波'})
  globalThis.__onShowCallbacks.forEach(callback=>callback());await flushPromises()
  expect(wrapper.get('input[placeholder="输入名字，或搜索艺人库"]').element.value).toBe('补充后的艺人')
  expect(wrapper.findAll('input').some(x=>x.element.value==='宁波')).toBe(true)
})
it('reviews voice intake without a project before submitting the editable draft',async()=>{
  wrapper=mount(PenPage,{props:{code:'B02'}});await flushPromises()
  await wrapper.findAll('button').find(b=>b.text()==='语音填写项目').trigger('tap')
  const assistant=wrapper.findComponent(DataAssistant)
  expect(assistant.props('intake')).toBe(true)
  assistant.vm.$emit('apply','intent',{name:'春日现场',city:'杭州',type:'show',entry_date:'2027-03-05',venue_capacity:'2000',venue_cost:'25000',
    budget_limit:'300000',ticket_tiers:[{name:'普通票',price:180,quantity:800}]});await flushPromises()
  expect(wrapper.findComponent(DataAssistant).exists()).toBe(false)
  expect(wrapper.get('input[placeholder="输入或口述项目名称"]').element.value).toBe('春日现场')
  expect(calls.some(c=>c.method==='POST' && c.url.endsWith('/projects'))).toBe(false)
  expect(wrapper.findAll('button').find(b=>b.text()==='专场演出').classes()).toContain('pen-selected')
  const quantity=wrapper.get('input[placeholder="张数"]')
  expect(quantity.element.value).toBe('800')
  await quantity.trigger('input',{detail:{value:'750'}})
  await wrapper.findAll('button').find(b=>b.text()==='保存意向并看判断').trigger('tap');await flushPromises()
  const body=calls.find(c=>c.method==='POST' && c.url.endsWith('/projects')).data
  expect(body).toMatchObject({name:'春日现场',type:'show',venue_capacity:2000,venue_cost:25000,ticket_tiers:[{name:'普通票',price:180,quantity:750}]})
  expect(body).not.toHaveProperty('entry_date')
  expect(body).not.toHaveProperty('budget_limit')
})
it('finance restores saved real inputs and displays returned revenue and profit',async()=>{
  store.set('ruiyin:project:3:5',7)
  const inputs={expected_attendance:100,avg_ticket_price:20,artist_fee:0,venue_cost:0,marketing_cost:0,production_cost:0}
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:o.method==='POST'?{total_cost:0,scenarios:{neutral:{revenue:2000,profit:2000}}}:[{input_snapshot:inputs,finance_result:null}]}})}
  wrapper=mount(PenPage,{props:{code:'B02c'}});await flushPromises()
  expect(wrapper.findAll('input').map(input=>input.element.value)).toEqual(['100','20','0','0','0','0'])
  await wrapper.findAll('button').find(button=>button.text()==='使用真实参数测算').trigger('tap');await flushPromises()
  expect(calls.find(o=>o.method==='POST').data).toEqual({project_id:7,...inputs})
  expect(wrapper.text()).toContain('收入2000')
  expect(wrapper.text()).toContain('利润2000')
})
it('switching space handles an immediate action-sheet selection after releasing the fetch lock',async()=>{
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:o.url.includes('/tenants/switch')?{token:'new-space-token',current_tenant:{id:6,name:'另一客户空间'}}:o.url.endsWith('/S02')?{items:[{title:'另一客户空间',context:{tenant_id:6}}]}:{projects:[]}}})}
  uni.showActionSheet=vi.fn(o=>o.success({tapIndex:0}))
  wrapper=mount(PenPage,{props:{code:'B01'}});await flushPromises()
  await wrapper.findAll('.pen-tab').find(tab=>tab.text()==='我的').trigger('tap')
  await wrapper.findAll('button').find(button=>button.text()==='切换客户空间').trigger('tap');await flushPromises()
  expect(calls.filter(o=>o.url.includes('/tenants/switch'))).toHaveLength(1)
  expect(store.get('starhub-token')).toBe('new-space-token')
  expect(store.get('starhub-tenant').id).toBe(6)
  expect(uni.reLaunch).toHaveBeenCalledWith({url:'/pages/b01/index'})
})
it('an empty space list never opens an invalid action sheet',async()=>{
  wrapper=mount(PenPage,{props:{code:'B01'}});await flushPromises()
  await wrapper.findAll('.pen-tab').find(tab=>tab.text()==='我的').trigger('tap')
  await wrapper.findAll('button').find(button=>button.text()==='切换客户空间').trigger('tap');await flushPromises()
  expect(uni.showActionSheet).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain('暂无记录')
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
it('login page loads only the captcha without requesting an authenticated workspace',async()=>{
  store.clear();wrapper=mount(PenPage,{props:{code:'X00'}});await flushPromises()
  expect(wrapper.text()).toContain('手机号快捷登录')
  expect(calls.map(o=>new URL(o.url).pathname)).toEqual(['/api/auth/captcha'])
  expect(uni.reLaunch).not.toHaveBeenCalled()
})
it('shares a public card to friends and timeline without project or session details',async()=>{
  wrapper=mount(SharePage);await flushPromises()
  expect(wrapper.get('[open-type="share"]').text()).toBe('发给好友')
  expect(globalThis.__friendShare()).toEqual({title:'锐音场 · 演出项目工作台',path:'/pages/share/index'})
  expect(globalThis.__timelineShare()).toEqual({title:'锐音场 · 演出项目工作台',query:''})
  await wrapper.findAll('button').find(b=>b.text()==='分享到朋友圈').trigger('tap')
  expect(wrapper.get('[role="status"]').text()).toContain('右上角')
  expect(calls).toHaveLength(0)
  await wrapper.findAll('button').find(b=>b.text()==='进入工作台').trigger('tap')
  expect(uni.reLaunch).toHaveBeenCalledWith({url:'/pages/x00/index'})
})
it('opens the same share page from login and the account panel',async()=>{
  wrapper=mount(LoginPanel);await flushPromises()
  await wrapper.findAll('button').find(b=>b.text()==='分享小程序').trigger('tap')
  expect(uni.navigateTo).toHaveBeenLastCalledWith({url:'/pages/share/index'})
  wrapper.unmount();uni.navigateTo.mockClear()
  wrapper=mount(PenPage,{props:{code:'B01'}});await flushPromises()
  await wrapper.findAll('.pen-tab').find(tab=>tab.text()==='我的').trigger('tap')
  await wrapper.findAll('button').find(b=>b.text()==='分享小程序').trigger('tap')
  expect(uni.navigateTo).toHaveBeenCalledWith({url:'/pages/share/index'})
})
it('returns a cached root account to the business login without opening the admin workspace',async()=>{
  store.set('starhub-user',{id:1,group_code:'root',account:'root'})
  wrapper=mount(LoginPanel);await flushPromises()
  expect(wrapper.text()).toContain('请使用业务账号登录')
  expect(store.has('starhub-token')).toBe(false)
  expect(uni.reLaunch).not.toHaveBeenCalled()
  expect(calls.map(o=>new URL(o.url).pathname)).toEqual(['/api/auth/captcha'])
})
it('login keeps real phone authorization label and requires consent',async()=>{
  store.clear();wrapper=mount(LoginPanel);await flushPromises()
  expect(wrapper.find('.pen-brand-mark').attributes('src')).toBe('/static/brand/ruiyin.svg')
  const button=wrapper.findAll('button').find(b=>b.text()==='手机号快捷登录')
  expect(button.attributes('open-type')).toBe('getPhoneNumber')
  expect(button.attributes('disabled')).toBeDefined()
  expect(wrapper.text()).not.toContain('微信')
})
it('compact login keeps all fields and lets the captcha refresh in its input row',async()=>{
  store.clear();wrapper=mount(LoginPanel);await flushPromises()
  expect(wrapper.get('.login-fields').findAll('.login-input')).toHaveLength(3)
  const row=wrapper.get('.login-captcha-row')
  expect(row.get('input').attributes('placeholder')).toBe('输入图形验证码')
  await row.get('.login-captcha').trigger('tap');await flushPromises()
  expect(calls.map(o=>new URL(o.url).pathname)).toEqual(['/api/auth/captcha','/api/auth/captcha'])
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
it('creates an artist account when the catalog has no candidates',async()=>{
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:o.method==='POST'?{id:23}:[]}})}
  wrapper=mount(UserCreate);await flushPromises()
  await wrapper.findAll('button').find(b=>b.text()==='艺人').trigger('tap')
  expect(wrapper.text()).toContain('暂不关联')
  const inputs=wrapper.findAll('input')
  for(const [i,value] of ['new_artist','新人','strong-password'].entries()) await inputs[i].trigger('input',{detail:{value}})
  await wrapper.findAll('button').find(b=>b.text()==='创建账号').trigger('tap');await flushPromises()
  const account=calls.find(o=>o.method==='POST').data
  expect(account).toMatchObject({group_code:'Artist',account:'new_artist'})
  expect(account).not.toHaveProperty('artist_id')
})
it('opens the personal profile form without a project or an artist binding',async()=>{
  store.set('starhub-user',{id:3,group_code:'Artist'})
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:{items:[],projects:[],members:[{id:9,group_code:'root',name:'资料审核人'}]}}})}
  wrapper=mount(PenPage,{props:{code:'A08'}});await flushPromises()
  await wrapper.findAll('button').find(b=>b.text()==='填写我的资料').trigger('tap')
  const panel=wrapper.findComponent(CollaborationPanel)
  expect(panel.text()).toContain('填写我的艺人资料')
  expect(wrapper.text()).toContain('我的作品')
  expect(wrapper.text()).not.toContain('进入履约任务')
  await panel.get('input[placeholder="事项标题"]').setValue('首次建档')
  await panel.findAll('button').find(b=>b.text()==='资料审核人').trigger('tap')
  await panel.findAll('input[placeholder="填写真实资料"]')[0].setValue('独立艺人')
  await panel.findAll('button').find(b=>b.text()==='保存协作草稿').trigger('tap');await flushPromises()
  const draft=calls.find(o=>o.method==='POST' && o.url.endsWith('/collaboration/items')).data
  expect(draft).toMatchObject({kind:'profile_change',recipient_id:9,payload:{name:'独立艺人'}})
  expect(draft).not.toHaveProperty('project_id')
})
it('opens the profile form directly from an unbound artist homepage',async()=>{
  store.set('starhub-user',{id:3,group_code:'Artist'})
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:{artist:null,items:[],projects:[],members:[{id:9,group_code:'root',name:'资料审核人'}]}}})}
  wrapper=mount(PenPage,{props:{code:'A01'}});await flushPromises()
  await wrapper.findAll('button').find(b=>b.text()==='填写艺人资料').trigger('tap');await flushPromises()
  expect(wrapper.findComponent(CollaborationPanel).text()).toContain('填写我的艺人资料')
  expect(wrapper.findComponent(CollaborationPanel).text()).not.toContain('授权项目')
  await wrapper.findAll('button').find(b=>b.text()==='返回工作台').trigger('tap');await flushPromises()
  expect(wrapper.findComponent(CollaborationPanel).exists()).toBe(false)
  expect(wrapper.findAll('button').some(b=>b.text()==='填写艺人资料')).toBe(true)
})
it('opens the fulfillment entry without rendering a profile form on opportunities',async()=>{
  store.set('starhub-user',{id:3,group_code:'Artist'})
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:{items:[],projects:[],members:[]}}})}
  wrapper=mount(PenPage,{props:{code:'A02'}});await flushPromises()
  expect(wrapper.text()).toContain('演出档期')
  await wrapper.findAll('button').find(b=>b.text()==='演出素材').trigger('tap')
  expect(wrapper.text()).toContain('本人演出邀请')
  expect(wrapper.text()).toContain('暂无记录')
  expect(wrapper.findComponent(CollaborationPanel).exists()).toBe(false)
  expect(wrapper.findAll('button').some(b=>b.text()==='进入履约任务')).toBe(true)
})
it('collaboration renders only server actions and validates a submission note',async()=>{
  const item={id:12,title:'交付事项',kind:'task',revision:3,status:'in_progress',payload:{instructions:'现场执行'},actions:['submit']}
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:{items:[item],members:[],projects:[]}}})}
  wrapper=mount(CollaborationPanel,{props:{prefix:'B',projectId:7}});await flushPromises()
  expect(wrapper.findAll('button').some(b=>b.text()==='验收通过')).toBe(false)
  await wrapper.findAll('button').find(b=>b.text()==='提交结果').trigger('tap')
  await wrapper.get('.collaboration-confirm').trigger('tap');await flushPromises()
  expect(wrapper.text()).toContain('请填写实际处理结果或原因')
  expect(calls.filter(o=>o.method==='POST')).toHaveLength(0)
  await wrapper.get('.collaboration-note').setValue('交付材料已核对')
  await wrapper.get('.collaboration-confirm').trigger('tap');await flushPromises()
  const posted=calls.find(o=>o.method==='POST')
  expect(posted.url).toMatch(/\/collaboration\/items\/12\/actions$/)
  expect(posted.data).toMatchObject({action:'submit',revision:3,note:'交付材料已核对'})
  expect(posted.data.request_key).toBeTruthy()
  expect(wrapper.find('.collaboration-action').exists()).toBe(false)
})
it('failed collaboration action keeps input and reuses its request key on retry',async()=>{
  const item={id:12,title:'待验收',kind:'task',revision:4,status:'submitted',payload:{},actions:['return']}
  let failed=false
  uni.request=o=>{calls.push(o);if(o.method==='POST' && !failed){failed=true;o.fail({});return}o.success({statusCode:200,data:{code:0,data:{items:[item],members:[],projects:[]}}})}
  wrapper=mount(CollaborationPanel,{props:{prefix:'B',projectId:7}});await flushPromises()
  await wrapper.findAll('button').find(b=>b.text()==='退回补充').trigger('tap')
  await wrapper.get('.collaboration-note').setValue('补齐交付凭证')
  await wrapper.get('.collaboration-confirm').trigger('tap');await flushPromises()
  expect(wrapper.get('.collaboration-note').element.value).toBe('补齐交付凭证')
  await wrapper.get('.collaboration-confirm').trigger('tap');await flushPromises()
  const posts=calls.filter(o=>o.method==='POST')
  expect(posts).toHaveLength(2)
  expect(posts[0].data.request_key).toBe(posts[1].data.request_key)
})
it('collaboration edits its payload with the saved revision',async()=>{
  const item={id:12,title:'草稿任务',kind:'task',revision:2,status:'draft',payload:{instructions:'原要求',due_date:''},actions:['edit','share']}
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:{items:[item],members:[],projects:[]}}})}
  wrapper=mount(CollaborationPanel,{props:{prefix:'B',projectId:7}});await flushPromises()
  await wrapper.findAll('button').find(b=>b.text()==='修改内容').trigger('tap')
  await wrapper.get('.collaboration-action input').setValue('核对后的要求')
  await wrapper.get('.collaboration-confirm').trigger('tap');await flushPromises()
  expect(calls.find(o=>o.method==='POST').data).toMatchObject({action:'edit',revision:2,payload:{instructions:'核对后的要求'}})
})
it('assistant accepts a question without a project but does not send empty messages',async()=>{
  uni.request=o=>{calls.push(o);o.success({statusCode:200,data:{code:0,data:{project_id:null,answer:'核对日期与场地'}}})}
  wrapper=mount(DataAssistant);await flushPromises()
  await wrapper.find('.qa-send').trigger('tap');await flushPromises()
  expect(calls.some(o=>o.url.endsWith('/agent/harness'))).toBe(false)
  await wrapper.find('textarea').trigger('input',{detail:{value:'需要准备什么？'}})
  await wrapper.find('.qa-send').trigger('tap');await flushPromises()
  expect(calls.find(o=>o.url.endsWith('/agent/harness')).data.project_id).toBeNull()
  expect(wrapper.text()).toContain('核对日期与场地')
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
it('fullscreen assistant leaves room for the native WeChat menu without moving the screen edge',async()=>{
  uni.getWindowInfo=()=>({statusBarHeight:24})
  vi.stubGlobal('wx',{getMenuButtonBoundingClientRect:()=>({bottom:56})})
  try{
    wrapper=mount(DataAssistant,{props:{projectId:7}});await flushPromises()
    expect(wrapper.get('.qa-screen').element.style.paddingTop).toBe('56px')
    expect(wrapper.get('.qa-screen').element.style.bottom).toBe('0px')
  }finally{vi.unstubAllGlobals()}
})
it('workbench tabs keep their labels alongside distinct color icons',async()=>{
  wrapper=mount(PenPage,{props:{code:'B01'}});await flushPromises()
  const tabs=wrapper.findAll('.pen-tab')
  expect(tabs.map(tab=>tab.text())).toEqual(['首页','项目','数据助手','待办','我的'])
  expect(tabs.map(tab=>tab.get('.pen-tab-icon').attributes('src'))).toEqual(
    ['home','projects','assistant','tasks','account'].map(name=>'/static/icons/tab-'+name+'.svg')
  )
})
it('bottom assistant opens the current project chat only once on a rapid double tap',async()=>{
  store.set('ruiyin:project:3:5',7)
  wrapper=mount(PenPage,{props:{code:'B01'}});await flushPromises()
  const tab=wrapper.get('.pen-assistant-tab')
  expect(tab.text()).toContain('数据助手')
  await tab.trigger('tap');await tab.trigger('tap')
  expect(uni.navigateTo.mock.calls).toEqual([[{url:'/pages/chat/index?project_id=7&return_code=B01'}]])
})
it('composer nests the voice and send icon buttons alongside the question input',async()=>{
  wrapper=mount(DataAssistant,{props:{projectId:7}});await flushPromises()
  const row=wrapper.get('.qa-input-row')
  expect(row.get('textarea').exists()).toBe(true)
  expect(row.get('.qa-attach .qa-action-icon').attributes('src')).toBe('/static/icons/paperclip.svg')
  expect(row.get('.qa-voice .qa-action-icon').attributes('src')).toBe('/static/icons/microphone.svg')
  expect(row.get('.qa-send .qa-action-icon').attributes('src')).toBe('/static/icons/send-plane.svg')
  expect(row.get('.qa-send').attributes('aria-label')).toBe('发送')
  expect(row.get('.qa-send').attributes('disabled')).toBeDefined()
  await row.get('textarea').trigger('input',{detail:{value:'真实问题'}})
  expect(row.get('.qa-send').attributes('disabled')).toBeUndefined()
})
it('the paperclip opens the picker and keeps the selected file removable',async()=>{
  uni.chooseMessageFile=vi.fn(o=>o.success({tempFiles:[{path:'/tmp/note.txt',name:'说明.txt',size:3}]}))
  uni.getFileSystemManager=()=>({readFile:o=>o.success({data:'YWJj'})})
  wrapper=mount(DataAssistant,{props:{projectId:7}});await flushPromises()
  const attach=wrapper.get('.qa-input-row .qa-attach')
  expect(attach.attributes('aria-label')).toBe('选择文件附件')
  await attach.trigger('tap');await flushPromises()
  expect(uni.chooseMessageFile).toHaveBeenCalledTimes(1)
  expect(wrapper.get('.qa-selected-media').text()).toContain('说明.txt')
  expect(wrapper.get('.qa-send').attributes('disabled')).toBeUndefined()
  await wrapper.get('.qa-clear-media').trigger('tap')
  expect(wrapper.find('.qa-selected-media').exists()).toBe(false)
  expect(wrapper.get('.qa-send').attributes('disabled')).toBeDefined()
})
it('recording shows animated waves and removes them when stopped',async()=>{
  let stopped
  const recorder={onStop:fn=>{stopped=fn},onError:vi.fn(),start:vi.fn(),stop:vi.fn(()=>stopped({tempFilePath:'/tmp/voice.mp3',fileSize:3}))}
  uni.getRecorderManager=()=>recorder
  uni.getFileSystemManager=()=>({readFile:o=>o.success({data:'YWJj'})})
  wrapper=mount(DataAssistant,{props:{projectId:7}});await flushPromises()
  wrapper.vm.voiceLabel='录音'
  await wrapper.get('.qa-voice').trigger('tap')
  expect(recorder.start).toHaveBeenCalledTimes(1)
  expect(wrapper.findAll('.qa-recording-bar')).toHaveLength(5)
  expect(wrapper.get('.qa-voice').attributes('aria-label')).toBe('结束录音')
  expect(wrapper.get('.qa-send').attributes('disabled')).toBeDefined()
  await wrapper.get('.qa-voice').trigger('tap');await flushPromises()
  expect(recorder.stop).toHaveBeenCalledTimes(1)
  expect(wrapper.find('.qa-recording-wave').exists()).toBe(false)
  expect(calls.find(o=>o.url.endsWith('/agent/harness')).data.audio).toEqual({name:'录音.mp3',data:'YWJj'})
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
it('stopping a request keeps the original attachment for retry and ignores its late answer',async()=>{
  const pending=[];const abort=vi.fn()
  uni.request=o=>{pending.push(o);return {abort}}
  uni.chooseMessageFile=o=>o.success({tempFiles:[{path:'/test',size:3,name:'报价.csv'}]})
  uni.getFileSystemManager=()=>({readFile:o=>o.success({data:'YWJj'})})
  wrapper=mount(DataAssistant,{props:{projectId:7}})
  await wrapper.get('.qa-attach').trigger('tap');await flushPromises()
  await wrapper.get('.qa-send').trigger('tap');await wrapper.get('.qa-stop').trigger('tap');await flushPromises()
  expect(abort).toHaveBeenCalledOnce()
  expect(wrapper.text()).toContain('已停止等待')
  pending[0].success({statusCode:200,data:{code:0,data:{answer:'过期回答'}}})
  await wrapper.get('.qa-retry').trigger('tap');await flushPromises()
  expect(pending[1].data.attachment).toEqual(pending[0].data.attachment)
  expect(wrapper.text()).not.toContain('过期回答')
})
it('selects an authorized project inside the assistant',async()=>{
  uni.request=o=>o.success({statusCode:200,data:{code:0,data:{projects:[{id:7,name:'当前授权项目'}]}}})
  wrapper=mount(DataAssistant);await wrapper.get('.qa-project').trigger('tap');await flushPromises()
  await wrapper.findAll('button').find(b=>b.text()==='当前授权项目').trigger('tap')
  expect(wrapper.emitted('project')).toEqual([[{id:7,name:'当前授权项目'}]])
})
it('role collaboration records do not expose unrelated task acceptance controls',async()=>{
  store.set('starhub-user',{id:3,group_code:'Government'})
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
