import {beforeEach,afterEach,it,expect,vi} from 'vitest'
import {render,screen,cleanup,waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {MemoryRouter} from 'react-router-dom'
import API from '../api'
import {SourceReviewBoard,ArtistMaterialsBoard,InvestorOverviewBoard} from './RoleBoards'
import {ProjectSourceReview} from './ProjectSourceReview'
import {projectIntakePayload} from './ProjectIntake'
vi.mock('../api',()=>({default:{get:vi.fn()}}))
beforeEach(()=>API.get.mockResolvedValue({data:{data:{}}}))
afterEach(()=>{cleanup();vi.clearAllMocks()})
const show=node=>render(<MemoryRouter>{node}</MemoryRouter>)
it('administrator uses protected source review with working filters',async()=>{
  API.get.mockResolvedValue({data:{data:{assets:[{id:1,source_name:'正式公告',asset_type:'research',status:'needs_review'}]}}})
  show(<SourceReviewBoard/>);expect(await screen.findByText('正式公告')).toBeInTheDocument()
  expect(API.get).toHaveBeenCalledWith('/workspaces/source-review',expect.anything())
  await userEvent.type(screen.getByLabelText('搜索来源'),'不存在');expect(screen.getByText('暂无记录')).toBeInTheDocument()
})
it('artist preserves missing binding and original panel order',async()=>{
  show(<ArtistMaterialsBoard/>);expect(await screen.findByText(/尚未关联艺人资料/)).toBeInTheDocument()
  expect(screen.getAllByRole('heading').map(n=>n.textContent)).toEqual(['所需资料 · 点选优先，缺项可存草稿','结果、证据与下一步处理','资料待核验'])
})
it('investor only requests project-grant filtered workspace and never invents IRR',async()=>{
  API.get.mockResolvedValue({data:{data:{projects:[{id:1,name:'授权项目',evidences:[{status:'pending'}]}]}}})
  show(<InvestorOverviewBoard/>);expect(await screen.findByRole('heading',{name:'授权项目'})).toBeInTheDocument()
  expect(API.get).toHaveBeenCalledWith('/decision/workspace',expect.anything());expect(screen.getByText('待测算')).toBeInTheDocument()
})
it('adoption requires explicit choice and keeps pending provenance',async()=>{
  const adopt=vi.fn(),row={record_id:1,field:'venue_capacity',value:1800,unit:'人',status:'pending',source_name:'公告'}
  show(<ProjectSourceReview project={{id:1}} result={{project_id:1,draft_candidates:[row]}} onAdopt={adopt}/>)
  expect(screen.getByRole('button',{name:'确认回填草稿'})).toBeDisabled()
  await userEvent.click(screen.getByRole('checkbox'));await userEvent.click(screen.getByRole('button',{name:'确认回填草稿'}))
  expect(adopt).toHaveBeenCalledWith([row]);expect(screen.getByRole('status')).toHaveTextContent('待核验状态保留')
})
it('stale candidates cannot be adopted for another project',()=>{
  show(<ProjectSourceReview project={{id:2}} result={{project_id:1,draft_candidates:[{record_id:1,field:'venue_capacity',value:1800}]}}/>)
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
})
it('project payload keeps actual ticket tiers and adopted financial fields',()=>{
  expect(projectIntakePayload({name:'项目',venue_capacity:1800,artist_fee:0,ticket_tiers:[{name:'看台',price:'680',quantity:'20'}]})).toMatchObject({venue_capacity:1800,artist_fee:0,ticket_tiers:[{name:'看台',price:680,quantity:20}]})
  expect(()=>projectIntakePayload({name:'项目',artist_fee:-1})).toThrow()
})
