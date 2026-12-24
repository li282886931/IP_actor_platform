import {cleanup,render,screen,within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {MemoryRouter,Route,Routes,useNavigate} from 'react-router-dom'
import {it,expect,vi,beforeEach,afterEach} from 'vitest'
import boards from './investorBoards.json'
import InvestorBoard,{InvestorSteps} from './InvestorBoard'
import {getDecisionWorkspace,decisionMutation} from '../decisionApi'
import {getCollaboration,collaborationMutation} from '../collaborationApi'
vi.mock('../decisionApi',()=>({getDecisionWorkspace:vi.fn(),decisionMutation:vi.fn()}))
vi.mock('../collaborationApi',()=>({getCollaboration:vi.fn(),collaborationMutation:vi.fn()}))
const user={id:2,group_code:'Investor'},project={id:5,name:'授权项目',evidences:[{id:19,name:'回款凭证',status:'pending'}]}
const open=code=>render(<MemoryRouter><InvestorBoard currentUser={user} initialCode={code}/></MemoryRouter>)
beforeEach(()=>{getDecisionWorkspace.mockResolvedValue({data:{data:{projects:[project],records:[]}}});getCollaboration.mockResolvedValue({data:{data:{projects:[{id:5,current_version_id:8,versions:[{id:8,version_no:2}]}],members:[{id:7,name:'负责人',group_code:'Organizer'}],items:[]}}})})
afterEach(()=>{cleanup();vi.clearAllMocks();localStorage.clear()})
it.each(Object.keys(boards))('renders the original board and role-safe project actions for %s',async code=>{
 const {container}=open(code);await screen.findByRole('heading',{level:2,name:code==='I01'?'资方工作台':code==='I09D'?boards.I09.title:boards[code].title})
 expect(container.querySelector('[data-pen-node]').dataset.penNode).toBe(boards[code].id)
 const steps=within(screen.getByRole('navigation',{name:'投资评估流程'})).getAllByRole('link')
 expect(steps).toHaveLength(6);expect(steps.every(el=>!el.href.includes('/workbench/B'))).toBe(true)
 expect(document.body.textContent).not.toContain('海湾现场')
 if(code==='I09D')expect(screen.getByRole('dialog')).toBeInTheDocument()
})
it('keeps incomplete receipts and IRR empty',async()=>{
 open('I01');await screen.findByRole('rowheader',{name:'保障凭证'})
 expect(screen.getByText('V2')).toBeInTheDocument();expect(screen.getByText(/暂不展示 IRR/)).toBeInTheDocument()
})
it('changes the active step for shared routes, artist view and browser back',async()=>{
 function Back(){const navigate=useNavigate();return <button onClick={()=>navigate(-1)}>上一步浏览记录</button>}
 render(<MemoryRouter initialEntries={['/investment/safeguards?project=5&step=3']}>
   <Back/><Routes>
     <Route path="/investment/safeguards" element={<InvestorSteps code="I09"/>}/>
     <Route path="/workbench/I11" element={<InvestorSteps code="I11"/>}/>
   </Routes>
 </MemoryRouter>)
 const nav=within(screen.getByRole('navigation',{name:'投资评估流程'}))
 const assertStep=(name)=>{
   expect(nav.getAllByRole('link').filter(link=>link.getAttribute('aria-current')==='step')).toHaveLength(1)
   expect(nav.getByRole('link',{name})).toHaveClass('current')
 }
 assertStep(/3 独立尽调/)
 await userEvent.click(nav.getByRole('link',{name:/3 独立尽调/}))
 assertStep(/3 独立尽调/)
 expect(nav.getByText('当前：独立尽调 · 查风险凭证')).toBeInTheDocument()
 expect(nav.getByRole('link',{name:/4 止损预案/})).toHaveAttribute('href','/workbench/I11?project=5&step=4')
 await userEvent.click(nav.getByRole('link',{name:/4 止损预案/}))
 assertStep(/4 止损预案/)
 await userEvent.click(screen.getByRole('button',{name:'上一步浏览记录'}))
 assertStep(/3 独立尽调/)
})
it('keeps the selected step when choosing another project',async()=>{
 getDecisionWorkspace.mockResolvedValue({data:{data:{projects:[project,{...project,id:6,name:'另一授权项目'}],records:[]}}})
 render(<MemoryRouter initialEntries={['/investment/safeguards?project=5&step=6']}><InvestorBoard currentUser={user} initialCode="I09"/></MemoryRouter>)
 await userEvent.selectOptions(await screen.findByLabelText('评估项目'),'6')
 const step=screen.getByRole('link',{name:/3 独立尽调/})
 expect(step).toHaveAttribute('aria-current','step')
 expect(step).toHaveAttribute('href','/investment/safeguards?project=6&step=3')
})
it('stores scoped custody drafts without claiming a payment or sending data',async()=>{
 open('I10');const input=await screen.findByLabelText('放款节点')
 await userEvent.type(input,'合同签署后复核');await userEvent.click(screen.getByText('保存草稿'))
 expect(screen.getByRole('status')).toHaveTextContent('本机')
 cleanup();open('I10');expect(await screen.findByLabelText('放款节点')).toHaveValue('合同签署后复核')
 expect(decisionMutation).not.toHaveBeenCalled()
})
it('submits an actual dated cashflow with project evidence and preserves past flows',async()=>{
 getDecisionWorkspace.mockResolvedValue({data:{data:{projects:[project],records:[{kind:'investment',id:3,project_id:5,revision:2,record_key:'stored',title:'已保存现金流',payload:{cashflows:[{date:'2026-01-01',amount:-100}],evidence_ids:[2]}}]}}})
 decisionMutation.mockResolvedValue({data:{data:{id:3}}})
 open('I07a');await userEvent.type(await screen.findByLabelText('现金流日期'),'2026-12-01')
 await userEvent.type(screen.getByLabelText('现金流金额（元）'),'110');await userEvent.selectOptions(screen.getByLabelText('关联凭证'),'19')
 await userEvent.click(screen.getByRole('button',{name:'保存现金流记录'}))
 expect(decisionMutation).toHaveBeenCalledWith('records',expect.objectContaining({revision:2,project_id:5,record_key:'stored',payload:{cashflows:[{date:'2026-01-01',amount:-100},{date:'2026-12-01',amount:110}],evidence_ids:[2,19]}}),expect.any(String))
})
it('sends an investment opinion using a saved draft revision and real recipient',async()=>{
 collaborationMutation.mockResolvedValueOnce({data:{data:{id:9,revision:1}}}).mockResolvedValueOnce({data:{data:{id:9,status:'shared'}}})
 open('I03');await userEvent.type(await screen.findByLabelText('投资条件 *'),'核对退出条款')
 await userEvent.selectOptions(screen.getByLabelText('接收角色'),'7');await userEvent.click(screen.getByRole('button',{name:'发送投资意见'}))
 expect(collaborationMutation.mock.calls.map(x=>x[0])).toEqual(['items','items/9/actions'])
 expect(collaborationMutation.mock.calls[0][1]).toMatchObject({project_id:5,recipient_id:7,version_id:8})
 expect(collaborationMutation.mock.calls[1][1]).toMatchObject({revision:1,action:'share'})
})
it('does not allow financial writes for collaboration-only members',async()=>{
 getCollaboration.mockResolvedValue({data:{data:{projects:[{id:5}],members:[],items:[]}}})
 open('I07a');expect(await screen.findByText(/缺少本项目财务/)).toBeInTheDocument()
 expect(screen.getByRole('button',{name:'保存现金流记录'})).toBeDisabled()
})
it('retains conditions and idempotency keys when sending fails after a draft is created',async()=>{
 const stored={data:{data:{id:9,revision:1}}}
 collaborationMutation.mockResolvedValueOnce(stored).mockRejectedValueOnce(new Error('回执失败')).mockResolvedValueOnce(stored).mockResolvedValueOnce({data:{data:{id:9,status:'shared'}}})
 open('I03');await userEvent.type(await screen.findByLabelText('投资条件 *'),'请核验')
 await userEvent.selectOptions(screen.getByLabelText('接收角色'),'7')
 const button=screen.getByRole('button',{name:'发送投资意见'})
 await userEvent.click(button);expect(await screen.findByRole('alert')).toBeInTheDocument()
 expect(screen.getByLabelText('投资条件 *')).toHaveValue('请核验')
 await userEvent.click(button)
 expect(collaborationMutation.mock.calls[2]).toEqual(collaborationMutation.mock.calls[0])
 expect(collaborationMutation.mock.calls[3]).toEqual(collaborationMutation.mock.calls[1])
})
