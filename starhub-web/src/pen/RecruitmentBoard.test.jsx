import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import RecruitmentBoard from './RecruitmentBoard'
import API from '../api'
import { canAccessRoute } from '../roleConfig'

vi.mock('../api',()=>({default:{get:vi.fn(),post:vi.fn()}}))
afterEach(()=>{cleanup();localStorage.clear();vi.resetAllMocks()})
const data = value => ({data:{data:value}})
const opening = {id:8,title:'公开活动',status:'open',revision:2,formats:['独唱'],source_url:'https://example.org/call'}
const application = {id:4,revision:1,status:'delivered',card:{name:'阿南',city:'成都',format:'独唱'},reason:'档期可用'}

it('shows the private organizer inbox and issues an invitation with a revision',async()=>{
  API.get.mockImplementation(path=>Promise.resolve(data(path.endsWith('/applications')?[application]:{projects:[],openings:[opening]})))
  API.post.mockResolvedValue(data({}))
  const user=userEvent.setup()
  render(<RecruitmentBoard scope="1:2:Organizer"/>)
  await user.click(await screen.findByRole('button',{name:'处理收到的申请'}))
  await user.click(await screen.findByRole('button',{name:'发出邀请'}))
  await user.type(screen.getByLabelText('处理说明'),'请确认排练与报酬')
  await user.click(screen.getByRole('button',{name:'确认处理'}))
  expect(await screen.findByText('已更新艺人回执。')).toBeTruthy()
  expect(API.post).toHaveBeenCalledWith('/artist-entry/openings/8/applications/4',expect.objectContaining({action:'invited',revision:1,note:'请确认排练与报酬'}),expect.anything())
})

it('restricts the organizer workbench and approval route to their respective roles',()=>{
  for(const role of ['Organizer','Admin','Artist','Investor','Brand','Government','Audience']){
    expect(canAccessRoute(role,'/workbench/B41')).toBe(role==='Organizer')
    expect(canAccessRoute(role,'/admin/recruitment')).toBe(role==='Admin')
  }
})
