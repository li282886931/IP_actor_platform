import {cleanup,render,screen,fireEvent,waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {afterEach,it,expect,vi} from 'vitest'
import Board,{governmentRoute} from './GovernmentBoard'
import layout from '../../../ip_actor_uniapp_x/pen/governmentLayout.json'
import API from '../api'
vi.mock('../api',()=>({default:{post:vi.fn()},getGovernmentWorkspace:async()=>({data:{data:{projects:[{id:5,name:'授权项目'}]}}})}))
vi.mock('../decisionApi',()=>({getDecisionWorkspace:async()=>({data:{data:{projects:[{id:5}],records:[]}}})}))
vi.mock('../collaborationApi',()=>({getCollaboration:async()=>({data:{data:{projects:[{id:5}],members:[{id:3,group_code:'Organizer',name:'处理人'}],items:[{id:8,project_id:9,kind:'supplement',title:'其他项目回执'}]}}})}))
afterEach(()=>{cleanup();localStorage.clear();vi.clearAllMocks()})
function open(code){return render(<MemoryRouter><Board currentUser={{id:7}} tenant={{id:1}} code={code}/></MemoryRouter>)}
it.each(Object.entries(layout.web))('displays only the government panels for %s',async(code,b)=>{const {container}=open(code);await screen.findByRole('navigation',{name:'八步项目导航'});expect([...container.querySelectorAll('[data-node]')].map(x=>x.dataset.node)).toEqual(b.frames.map(x=>x.id));expect(screen.queryByText('其他项目回执')).toBeNull();expect(container.querySelector('.role-workspace,.pen-contextbar')).toBeNull();expect(governmentRoute('/workbench/'+code)).toBe(code);expect(document.querySelector('dialog')!==null).toBe(code==='G09D')})
it('keeps the draft when sharing fails, then reuses the same two request keys',async()=>{open('G03');fireEvent.change(await screen.findByLabelText('待补材料 *'),{target:{value:'正式文号'}});fireEvent.change(screen.getByLabelText('截止日期'),{target:{value:'2027-02-01'}});fireEvent.change(screen.getByLabelText(/接收角色/),{target:{value:'3'}})
API.post.mockImplementation(async path=>{if(path.endsWith('actions')&&API.post.mock.calls.length===2)throw new Error('请重试');return {data:{data:{id:12,revision:1}}}})
fireEvent.click(screen.getByText('发送补件要求'));await screen.findByText('请重试');fireEvent.click(screen.getByText('发送补件要求'));await waitFor(()=>expect(API.post).toHaveBeenCalledTimes(4));const calls=API.post.mock.calls;expect(calls[2][1]).toEqual(calls[0][1]);expect(calls[3][1]).toEqual(calls[1][1]);expect(calls[1][0]).toBe('/collaboration/items/12/actions')})
it('normalizes old city links without matching other roles',()=>{expect(governmentRoute('/city/assets/')).toBe('G06');expect(governmentRoute('/collaboration')).toBe('G03');expect(governmentRoute('/workbench/I01')).toBeNull()})
