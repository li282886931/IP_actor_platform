import { cleanup,render,screen,waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach,expect,it,vi } from 'vitest'
import API from '../api'
import TicketScenarios from './TicketScenarios'

vi.mock('../api',()=>({default:{get:vi.fn(),post:vi.fn()}}))
afterEach(()=>{cleanup();vi.clearAllMocks()})

it('calculates explicit tiers before saving and confirms the saved version',async()=>{
  API.get.mockResolvedValue({data:{data:null}})
  const result={scenarios:[{key:'base',profit:600,sold:20,net:1600}],adjusted_cost:1000,pure_breakeven:.125}
  API.post.mockResolvedValueOnce({data:{data:{result}}}).mockResolvedValueOnce({data:{data:{id:8,payload:{result}}}})
  const user=userEvent.setup()
  render(<MemoryRouter><TicketScenarios projectId={7}/></MemoryRouter>)
  const save=screen.getByRole('button',{name:'保存测算版本'})
  expect(save).toBeDisabled()
  await waitFor(()=>expect(screen.getByLabelText('票档 1')).toBeEnabled())
  for(const [label,value] of [['票档 1','内场'],['票价 1','100'],['座位 1','100'],['赠票 1','0'],['压力 1','10'],['基准 1','20'],['乐观 1','30'],['项目总成本（元）','1000'],['净票房率（%）','80']]){
    await user.type(screen.getByLabelText(label),value)
  }
  await user.selectOptions(screen.getByLabelText('赠票是否已计入预算'),'true')
  await user.click(screen.getByRole('button',{name:'重新计算'}))
  expect(await screen.findByText('600 元')).toBeVisible()
  expect(API.post).toHaveBeenCalledWith('/projects/7/ticket-scenarios',expect.objectContaining({
    total_cost:1000,net_ticket_rate:.8,tickets:[{name:'内场',price:100,seats:100,gifts:0,sales:{conservative:10,base:20,optimistic:30}}],
  }))
  await user.click(save)
  expect(await screen.findByText(/已保存测算记录 #8/)).toBeVisible()
  expect(API.post.mock.calls[1][0]).toBe('/projects/7/ticket-scenarios?persist=true')
})
