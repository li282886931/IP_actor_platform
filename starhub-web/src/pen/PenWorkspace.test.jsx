import { beforeEach,afterEach,it,expect,vi } from 'vitest'
import { render,screen,cleanup,waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import PenWorkspace from './PenWorkspace'
import API from '../api'
vi.mock('../api',()=>({default:{get:vi.fn(),post:vi.fn()}}))
vi.mock('../pages/BusinessWorkspace',()=>({default:()=> <div>主办方经营工作台</div>}))
vi.mock('../pages/DecisionPlatform',()=>({default:()=> <div>决策事项</div>}))
vi.mock('../components/ReportSuite',()=>({default:({projectId})=><div>报告项目 {projectId}</div>}))
vi.mock('../components/LiveAnalysis',()=>({default:()=> <div>真实资料助手</div>}))
beforeEach(()=>{localStorage.clear();localStorage.setItem('starhub-tenant',JSON.stringify({id:2,name:'授权空间'}));API.get.mockResolvedValue({data:{code:0,data:{projects:[]}}})})
afterEach(()=>{cleanup();vi.clearAllMocks()})
function show(code,role='B'){return render(<MemoryRouter><PenWorkspace initialCode={code} role={role} currentUser={{id:4,group_code:role}}/></MemoryRouter>)}
it('restores account-scoped intent and permits partial input',async()=>{
  localStorage.setItem('ruiyin:intent:4:2',JSON.stringify({city:'杭州'}))
  show('B02');expect(screen.getByDisplayValue('杭州')).toBeInTheDocument()
  API.post.mockResolvedValue({data:{data:{id:8}}})
  await userEvent.click(screen.getByRole('button',{name:'保存意向并看判断'}))
  await waitFor(()=>expect(API.post).toHaveBeenCalledWith('/projects',expect.objectContaining({city:'杭州'}),expect.anything()))
})
it('prevents empty intents without creating a project',async()=>{
  show('B02');await userEvent.click(screen.getByRole('button',{name:'保存意向并看判断'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('至少填写')
  expect(API.post).not.toHaveBeenCalled()
})
it('role mismatch does not fetch protected project data',async()=>{
  show('I02');expect(screen.getByRole('alert')).toHaveTextContent('缺少当前页面权限')
  expect(API.get).not.toHaveBeenCalled()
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
  localStorage.setItem('ruiyin:project:4:2','7');show('B12')
  const user=userEvent.setup();await user.click(screen.getByRole('button',{name:'数据助手'}))
  expect(screen.getByLabelText('数据助手')).toHaveTextContent('真实资料助手')
  await user.click(screen.getByRole('button',{name:'关闭'}));expect(screen.queryByLabelText('数据助手')).not.toBeInTheDocument()
})
