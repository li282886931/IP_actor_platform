import {cleanup,render,screen,waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {it,expect,vi,beforeEach,afterEach} from 'vitest'
import API from '../api'
import HarnessChat from './HarnessChat'

vi.mock('../api',()=>({default:{post:vi.fn()}}))
beforeEach(()=>{vi.clearAllMocks();localStorage.clear()})
afterEach(cleanup)

it('sends attachment and audio in one authorized turn and only applies checked suggestions',async()=>{
  const user=userEvent.setup(),onApply=vi.fn()
  API.post.mockResolvedValue({data:{data:{project_id:7,answer_mode:'ai',answer:'核对后确认',voice_mode:'multimodal',
    transcript:'预计人数 1200 人',attachment:{name:'项目.txt'},suggestions:[
      {field:'expected_attendance',value:1200,evidence:'预计人数 1200 人'},{field:'city',value:'杭州',evidence:'意向城市杭州'}]}}})
  render(<HarnessChat projectId={7} onApply={onApply}/>)
  await user.upload(screen.getByLabelText('选择附件'),new File(['内容'],'项目.txt',{type:'text/plain'}))
  await user.upload(screen.getByLabelText('选择语音'),new File(['sample'],'录音.wav',{type:'audio/wav'}))
  await user.click(screen.getByRole('button',{name:'发送'}))
  expect(await screen.findByText(/多模态语音分析/)).toBeInTheDocument()
  expect(API.post).toHaveBeenCalledWith('/agent/harness',expect.objectContaining({project_id:7,attachment:expect.objectContaining({name:'项目.txt'}),audio:expect.objectContaining({name:'录音.wav'})}),expect.anything())
  expect(onApply).not.toHaveBeenCalled()
  await user.click(screen.getByRole('checkbox',{name:/预计人数/}))
  await user.click(screen.getByRole('button',{name:'回填测算'}))
  expect(onApply).toHaveBeenCalledWith('finance',{expected_attendance:'1200'})
})

it('keeps the input for retry when the model cannot answer',async()=>{
  const user=userEvent.setup()
  API.post.mockResolvedValue({data:{data:{project_id:7,answer_mode:'unavailable',answer:'模型不可用'}}})
  render(<HarnessChat projectId={7}/>)
  await user.type(screen.getByLabelText('问题'),'保留这条问题')
  await user.click(screen.getByRole('button',{name:'发送'}))
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('可重试'))
  expect(screen.getByLabelText('问题')).toHaveValue('保留这条问题')
})
