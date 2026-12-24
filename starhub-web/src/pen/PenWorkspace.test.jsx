import { beforeEach,afterEach,it,expect,vi } from 'vitest'
import { render,screen,cleanup,waitFor,within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter,Route,Routes } from 'react-router-dom'
import PenWorkspace from './PenWorkspace'
import API from '../api'
import { collaborationMutation, getCollaboration } from '../collaborationApi'
vi.mock('../api',()=>({default:{get:vi.fn(),post:vi.fn()}}))
vi.mock('../collaborationApi',()=>({getCollaboration:vi.fn(),collaborationMutation:vi.fn()}))
vi.mock('../pages/BusinessWorkspace',()=>({default:()=> <div>主办方经营工作台</div>}))
vi.mock('../pages/DecisionPlatform',()=>({default:()=> <div>决策事项</div>}))
vi.mock('../components/ReportSuite',()=>({default:({projectId})=><div>报告项目 {projectId}</div>}))
vi.mock('../components/HarnessChat',()=>({default:({intake,onApply})=> <div>真实资料助手{intake&&<button onClick={()=>onApply('intent',{
  name:'春日现场',city:'杭州',venue:'杭州剧院',venue_capacity:'2000',venue_cost:'25000',budget_limit:'300000',
  ticket_tiers:[{name:'普通票',price:180,quantity:800}],
})}>填入识别结果</button>}</div>}))
beforeEach(()=>{localStorage.clear();localStorage.setItem('starhub-tenant',JSON.stringify({id:2,name:'授权空间'}));API.get.mockResolvedValue({data:{code:0,data:{projects:[]}}})})
afterEach(()=>{cleanup();vi.clearAllMocks()})
function show(code,role='Organizer'){
  const props={role,currentUser:{id:4,group_code:role}}
  return render(<MemoryRouter initialEntries={['/workbench/'+code]} future={{v7_startTransition:true,v7_relativeSplatPath:true}}>
    <Routes><Route path="/workbench/:code" element={<PenWorkspace {...props}/>}/>
      <Route path="/operations/projects" element={<PenWorkspace {...props} initialCode="B01"/>}/>
    </Routes>
  </MemoryRouter>)
}
it('restores account-scoped intent and permits partial input',async()=>{
  localStorage.setItem('ruiyin:intent:4:2',JSON.stringify({city:'杭州'}))
  show('B25');expect(screen.getByDisplayValue('杭州')).toBeInTheDocument()
  API.post.mockResolvedValue({data:{data:{id:8}}})
  await userEvent.click(screen.getByRole('button',{name:'保存意向并看判断'}))
  await waitFor(()=>expect(API.post).toHaveBeenCalledWith('/projects',expect.objectContaining({city:'杭州'}),expect.anything()))
})
it('prevents empty intents without creating a project',async()=>{
  show('B25');await userEvent.click(screen.getByRole('button',{name:'保存意向并看判断'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('至少填写')
  expect(API.post).not.toHaveBeenCalled()
})
it('keeps voice-filled venue capacity and submits edited operating fields and ticket tiers',async()=>{
  show('B02')
  const user=userEvent.setup()
  await user.click(screen.getByRole('button',{name:'语音填写项目'}))
  await user.click(screen.getByRole('button',{name:'填入识别结果'}))
  expect(API.post).not.toHaveBeenCalled()
  const capacity=await screen.findByRole('spinbutton',{name:'场馆容量（座）'})
  expect(capacity).toHaveValue(2000)
  const cost=screen.getByRole('spinbutton',{name:'场馆费用（元）'})
  await user.clear(cost)
  await user.type(cost,'26000')
  API.post.mockResolvedValue({data:{data:{id:8,name:'春日现场'}}})
  await user.click(screen.getByRole('button',{name:'下一步：核对条件'}))
  await waitFor(()=>expect(API.post).toHaveBeenCalledWith('/projects',expect.objectContaining({
    name:'春日现场',venue:'杭州剧院',venue_capacity:2000,venue_cost:26000,
    ticket_tiers:[{name:'普通票',price:180,quantity:800}],
  }),expect.anything()))
  expect(API.post.mock.calls[0][1]).not.toHaveProperty('budget_limit')
})
it('role mismatch does not fetch protected project data',async()=>{
  show('I02');expect(screen.getByRole('alert')).toHaveTextContent('缺少当前页面权限')
  expect(API.get).not.toHaveBeenCalled()
})
it('B12 explicitly adopts into scoped draft and B02 updates the existing project',async()=>{
  const project={id:7,name:'授权项目',city:'杭州'}
  API.get.mockImplementation(path=>Promise.resolve({data:{data:path==='/decision/workspace'?{projects:[project]}:{project_id:7,sources:[],draft_candidates:[{record_id:1,field:'venue_capacity',value:1800,unit:'人',status:'pending',source_name:'正式公告'}]}}}))
  API.post.mockResolvedValue({data:{data:{id:20}}})
  localStorage.setItem('ruiyin:project:4:2','7');show('B12')
  await userEvent.click(await screen.findByRole('checkbox'))
  await userEvent.click(screen.getByRole('button',{name:'确认回填草稿'}))
  expect(API.post).not.toHaveBeenCalled()
  expect(JSON.parse(localStorage.getItem('ruiyin:intent:4:2'))).toMatchObject({_project_id:7,venue_capacity:1800})
  await userEvent.click(screen.getByRole('link',{name:'复核项目草稿'}))
  await userEvent.click(await screen.findByRole('button',{name:'下一步：核对条件'}))
  await waitFor(()=>expect(API.post).toHaveBeenCalledWith('/projects/7/versions',expect.objectContaining({venue_capacity:1800}),expect.anything()))
})
it('H sources never request administrator connector definitions',async()=>{
  API.get.mockImplementation(path=>Promise.resolve({data:{data:path==='/decision/workspace'?{projects:[{id:7,name:'项目'}]}:{project_id:7,sources:[]}}}))
  localStorage.setItem('ruiyin:project:4:2','7');show('H01')
  await screen.findByText('当前项目授权来源')
  await waitFor(()=>expect(API.get).toHaveBeenCalledWith('/projects/7/data-context',expect.anything()))
  expect(API.get.mock.calls.some(([path])=>path==='/connector-definitions')).toBe(false)
})
it('missing project requires selection before report binding',()=>{
  show('B40');expect(screen.queryByText(/报告项目/)).not.toBeInTheDocument()
  expect(screen.getByText('请先选择有权限的项目。')).toBeInTheDocument()
})
it('failed requests provide a working retry action',async()=>{
  API.get.mockRejectedValueOnce(new Error('offline'))
  show('B29');expect(await screen.findByRole('alert')).toHaveTextContent('加载失败，请重试')
  API.get.mockResolvedValue({data:{data:{projects:[]}}})
  await userEvent.click(screen.getByRole('button',{name:'重试'}))
  await waitFor(()=>expect(screen.queryByRole('alert')).not.toBeInTheDocument())
})
it('data assistant opens and closes through its visible controls',async()=>{
  API.get.mockImplementation(path=>Promise.resolve({data:{data:path==='/decision/workspace'?{projects:[{id:7,name:'授权项目'}]}:{sources:[]}}}))
  localStorage.setItem('ruiyin:project:4:2','7');show('B12')
  const user=userEvent.setup(), trigger=screen.getByRole('button',{name:'数据助手'})
  expect(trigger).toHaveAttribute('aria-expanded','false')
  await user.click(trigger)
  expect(trigger).toHaveAttribute('aria-expanded','true')
  expect(await within(screen.getByRole('dialog',{name:'锐音场 · 数据助手'})).findByText('真实资料助手')).toBeInTheDocument()
  await user.click(screen.getByRole('button',{name:'关闭'}))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(trigger).toHaveAttribute('aria-expanded','false')
})
it('loads the project list on demand when opening the assistant from a role home page',async()=>{
  API.get.mockResolvedValue({data:{data:{projects:[{id:7,name:'资方已授权项目'}]}}})
  show('I01','Investor')
  await userEvent.click(screen.getByRole('button',{name:'数据助手'}))
  const dialog=within(screen.getByRole('dialog',{name:'锐音场 · 数据助手'}))
  expect(await dialog.findByRole('option',{name:'资方已授权项目'})).toBeInTheDocument()
  await userEvent.selectOptions(dialog.getByLabelText('当前项目'),'7')
  expect(dialog.getByText('真实资料助手')).toBeInTheDocument()
})
it('project operations groups authorized activity and filters the project list by city',async()=>{
  API.get.mockResolvedValue({data:{data:{projects:[
    {id:7,name:'杭州场',city:'杭州',type:'concert',stage:'initiation',status:'draft'},
    {id:8,name:'南京场',city:'南京',type:'festival',stage:'review',status:'completed',version_no:2},
  ]}}})
  show('B01')
  await screen.findByRole('rowheader',{name:'南京场'})
  expect(screen.getByRole('navigation',{name:'八步项目导航'}).querySelectorAll('a')).toHaveLength(8)
  expect(screen.getByText('项目动态').querySelector('img')).toHaveAttribute('src', expect.stringContaining('activity-speaker.svg'))
  expect(screen.getByText('V02')).toBeInTheDocument()
  await userEvent.click(screen.getByText('查看全部'))
  expect(screen.getByText('已完成',{selector:'h3'})).toBeVisible()
  await userEvent.selectOptions(screen.getByLabelText('城市'),'杭州')
  expect(screen.queryByRole('rowheader',{name:'南京场'})).not.toBeInTheDocument()
  expect(screen.getByRole('rowheader',{name:'杭州场'})).toBeVisible()
})

it('saves incomplete intake locally without submitting and restores it from the project list',async()=>{
  show('B02')
  const user=userEvent.setup()
  const intake=within(screen.getByRole('dialog',{name:'新建演唱会项目'}))
  await user.type(intake.getByRole('combobox',{name:'城市'}),'杭州')
  await user.click(intake.getByRole('button',{name:'保存草稿'}))
  expect(API.post).not.toHaveBeenCalled()
  await user.click(await screen.findByRole('link',{name:/新建项目/}))
  expect(within(await screen.findByRole('dialog',{name:'新建演唱会项目'})).getByDisplayValue('杭州')).toBeVisible()
})
it('B02 venue selection fills real city, venue id and capacity and saves ticket tiers',async()=>{
  API.get.mockImplementation(path=>Promise.resolve({data:{data:path==='/decision/workspace'?{projects:[{id:7,name:'项目'}]}:path.startsWith('/miniapp/')?{items:[{id:'venue-2',title:'真实场馆',context:{venue_id:2,city:'杭州',capacity:1800}}]}:[]}}))
  localStorage.setItem('ruiyin:project:4:2','7');show('B02')
  const dialog=within(await screen.findByRole('dialog',{name:'新建演唱会项目'}))
  await waitFor(()=>expect(API.get).toHaveBeenCalledWith('/miniapp/screens/S24?project_id=7',expect.anything()))
  await userEvent.type(dialog.getByRole('combobox',{name:/场馆/}),'真实场馆')
  await userEvent.click(dialog.getByRole('button',{name:'添加票档'}))
  await userEvent.type(dialog.getByRole('spinbutton',{name:'票价（元）'}),'680')
  await userEvent.type(dialog.getByRole('spinbutton',{name:'张数'}),'20')
  const draft=JSON.parse(localStorage.getItem('ruiyin:intent:4:2'))
  expect(draft).toMatchObject({venue_id:2,venue_capacity:1800,city:'杭州',ticket_tiers:[{price:'680',quantity:'20'}]})
  expect(API.post).not.toHaveBeenCalled()
})

it('creates the project with supported fields only, then shows the landing checklist',async()=>{
  show('B02')
  const user=userEvent.setup()
  const intake=within(screen.getByRole('dialog',{name:'新建演唱会项目'}))
  await user.click(intake.getByRole('button',{name:'下一步：核对条件'}))
  expect(API.post).not.toHaveBeenCalled()
  await user.type(intake.getByRole('textbox',{name:/项目名称/}),'杭州演出')
  await user.click(intake.getByRole('radio',{name:'音乐节'}))
  await user.type(intake.getByRole('spinbutton',{name:'预算上限（元）'}),'400')
  await user.click(intake.getByRole('radio',{name:'清权中'}))
  await user.type(intake.getByRole('spinbutton',{name:'已落实资金（元）'}),'0')
  API.post.mockResolvedValue({data:{data:{id:8,name:'杭州演出'}}})
  await user.click(intake.getByRole('button',{name:'下一步：核对条件'}))
  expect(await screen.findByRole('heading',{name:'条件清单'})).toBeVisible()
  const [,body]=API.post.mock.calls[0]
  expect(body).toMatchObject({name:'杭州演出',type:'festival',available_funds:0})
  expect(body).not.toHaveProperty('budget_limit')
  expect(body).not.toHaveProperty('copyright_status')
})

it('uses the real ticket board beneath the B03D assistant variant',async()=>{
  localStorage.setItem('ruiyin:project:4:2','7')
  API.get.mockImplementation(path=>Promise.resolve({data:{data:path==='/decision/workspace'?{projects:[{id:7,name:'授权项目'}]}:null}}))
  show('B03D')
  expect(screen.getByRole('dialog',{name:'锐音场 · 数据助手'})).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button',{name:'关闭'}))
  expect(screen.getByRole('heading',{name:'分档票价与销量'})).toBeVisible()
  await waitFor(()=>expect(API.get).toHaveBeenCalledWith('/projects/7/ticket-scenarios',expect.anything()))
  expect(document.querySelector('.pen-scene')).toHaveAttribute('data-pen-code','B03D')
})

it('does not query an unlisted project cached in local storage',async()=>{
  localStorage.setItem('ruiyin:project:4:2','42')
  show('B11')
  await waitFor(()=>expect(API.get).toHaveBeenCalledTimes(1))
  expect(API.get.mock.calls[0][0]).toBe('/decision/workspace')
  expect(screen.getByLabelText('当前项目')).toHaveValue('')
  expect(API.post).not.toHaveBeenCalled()
})

it('groups real source summaries after filtering and selecting an authorized project',async()=>{
  API.get.mockImplementation(path=>Promise.resolve({data:{data:path==='/decision/workspace'?{projects:[
    {id:7,name:'授权音乐节',type:'festival'}, {id:8,name:'授权专场',type:'show'},
  ]}:{sources:[{source_id:11,source_name:'场馆凭证',topic_record_counts:{场馆与城市:2}}]}}}))
  show('B11')
  const user=userEvent.setup()
  await screen.findByRole('option',{name:'授权音乐节'})
  await user.click(screen.getByRole('button',{name:'音乐节'}))
  expect(screen.queryByRole('option',{name:'授权专场'})).not.toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('当前项目'),'7')
  expect(await screen.findByText(/场馆凭证/)).toBeVisible()
  expect(API.get).toHaveBeenCalledWith('/projects/7/data-context',expect.anything())
  expect(API.post).not.toHaveBeenCalled()
})

it('creates a version-bound B29 task draft without publishing it',async()=>{
  localStorage.setItem('ruiyin:project:4:2','7')
  API.get.mockResolvedValue({data:{data:{projects:[{id:7,name:'授权项目'}]}}})
  const data={projects:[{id:7,current_version_id:12}],members:[{id:4,name:'当前账号',group_code:'Organizer'},{id:9,name:'负责人甲',group_code:'Organizer'}],items:[]}
  getCollaboration.mockResolvedValue({data:{data}})
  collaborationMutation.mockResolvedValue({data:{data:{id:31,status:'draft'}}})
  show('B29')
  const user=userEvent.setup()
  await user.click(await screen.findByRole('checkbox',{name:'场馆'}))
  expect(screen.queryByRole('option',{name:'当前账号'})).not.toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('负责人'),'9')
  await user.type(screen.getByLabelText('已有证明材料编号'),'14')
  await user.click(screen.getByRole('button',{name:'保存草稿'}))
  expect(await screen.findByText(/草稿已保存，尚未发送/)).toBeVisible()
  expect(collaborationMutation).toHaveBeenCalledTimes(1)
  expect(collaborationMutation).toHaveBeenCalledWith('items',{
    kind:'task', title:'补齐落地条件：场馆', project_id:7, recipient_id:9, version_id:12,
    payload:{instructions:'需补齐：场馆。',evidence_ids:[14]},
  },expect.any(String))
  expect(API.post).not.toHaveBeenCalled()
})
