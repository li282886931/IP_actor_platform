import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {it,expect,vi,beforeEach,afterEach} from 'vitest'
import {runHarnessStream} from '../harnessStream'
import HarnessChat from './HarnessChat'

vi.mock('../harnessStream',()=>({runHarnessStream:vi.fn()}))
beforeEach(()=>{runHarnessStream.mockReset();localStorage.clear()})
afterEach(()=>{cleanup();vi.unstubAllGlobals()})
it('offers reviewed dictation fields before filling a new project',async()=>{
  const apply=vi.fn(),user=userEvent.setup()
  runHarnessStream.mockResolvedValue({project_id:null,answer:'请核对',transcript:'春日现场，杭州',suggestions:[
    {field:'name',value:'春日现场',evidence:'春日现场'},{field:'city',value:'杭州',evidence:'杭州'},
    {field:'type',value:'festival',evidence:'音乐节'},{field:'venue_cost',value:25000,evidence:'场租2.5万元'},
    {field:'ticket_tiers',value:[{name:'普通票',price:180,quantity:800}],evidence:'普通票180元800张'}]})
  render(<HarnessChat intake onApply={apply}/>)
  await user.upload(screen.getByLabelText('选择语音'),new File(['voice'],'口述.wav',{type:'audio/wav'}))
  await user.click(screen.getByRole('button',{name:'发送'}))
  expect((await screen.findByText('语音转写：')).parentElement).toHaveTextContent('春日现场，杭州')
  expect(runHarnessStream.mock.calls[0][0]).toMatchObject({purpose:'project_intake',project_id:null})
  expect(apply).not.toHaveBeenCalled()
  expect(screen.getByRole('checkbox',{name:/票档：普通票 180 元 × 800 张/})).toBeChecked()
  await user.click(screen.getByRole('checkbox',{name:/意向城市/}))
  await user.click(screen.getByRole('button',{name:'填入项目表单'}))
  expect(apply).toHaveBeenCalledWith('intent',{name:'春日现场',type:'festival',venue_cost:'25000',ticket_tiers:[{name:'普通票',price:180,quantity:800}]})
})
it('answers without an assigned project and never offers project writeback',async()=>{
  runHarnessStream.mockResolvedValueOnce({project_id:null,answer_mode:'ai',answer:'核对场地和日期',readings:[],suggestions:[]})
  render(<HarnessChat/>)
  await userEvent.type(screen.getByLabelText('问题'),'如何筹备演出？')
  await userEvent.click(screen.getByRole('button',{name:'发送'}))
  expect(await screen.findByText('核对场地和日期')).toBeVisible()
  expect(runHarnessStream).toHaveBeenCalledWith(expect.objectContaining({project_id:null}),expect.anything())
  expect(screen.queryByText('回填测算')).toBeNull()
})

it('sends with Enter, keeps Shift+Enter as a newline and ignores IME confirmation',async()=>{
  const user=userEvent.setup()
  runHarnessStream.mockResolvedValueOnce({project_id:7,answer_mode:'ai',answer:'已核对'})
  render(<HarnessChat projectId={7}/>)
  const input=screen.getByLabelText('问题')
  await user.type(input,'第一行')
  expect(screen.getByText('回车发送，Shift + 回车换行')).toBeVisible()
  expect(input).toHaveAccessibleDescription('回车发送，Shift + 回车换行')
  await user.keyboard('{Shift>}{Enter}{/Shift}')
  await user.type(input,'第二行')
  fireEvent.keyDown(input,{key:'Enter',isComposing:true})
  expect(input).toHaveValue('第一行\n第二行')
  expect(runHarnessStream).not.toHaveBeenCalled()
  await user.keyboard('{Enter}')
  expect(await screen.findByText('已核对')).toBeInTheDocument()
  expect(runHarnessStream).toHaveBeenCalledTimes(1)
  expect(runHarnessStream).toHaveBeenCalledWith(expect.objectContaining({message:'第一行\n第二行'}),expect.anything())
})

it('keeps the recording on stop and submits the latest draft only after explicit confirmation',async()=>{
  const user=userEvent.setup(),stopTrack=vi.fn()
  const stream={getTracks:()=>[{stop:stopTrack}]}
  vi.stubGlobal('navigator',{...navigator,mediaDevices:{getUserMedia:vi.fn().mockResolvedValue(stream)}})
  vi.stubGlobal('MediaRecorder',class {
    constructor(stream){this.stream=stream;this.mimeType='audio/webm';this.state='inactive'}
    start(){this.state='recording'}
    stop(){
      this.state='inactive'
      this.ondataavailable({data:new Blob(['voice-bytes'],{type:this.mimeType})})
      this.onstop()
    }
  })
  runHarnessStream.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({project_id:7,answer_mode:'ai',answer:'收到录音'})
  render(<HarnessChat projectId={7}/>)
  await user.click(screen.getByRole('button',{name:'录音'}))
  const stop=await screen.findByRole('button',{name:'停止录音'})
  await user.type(screen.getByLabelText('问题'),'录音时补充的问题')
  expect(runHarnessStream).not.toHaveBeenCalled()
  await user.click(stop)
  expect(await screen.findByRole('button',{name:'移除语音'})).toBeInTheDocument()
  expect(runHarnessStream).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button',{name:'发送'}))
  const payload=expect.objectContaining({project_id:7,message:'录音时补充的问题',audio:expect.objectContaining({name:'录音.webm'})})
  expect(await screen.findByRole('alert')).toHaveTextContent('请重试这条消息')
  expect(runHarnessStream).toHaveBeenCalledTimes(1)
  expect(runHarnessStream).toHaveBeenNthCalledWith(1,payload,expect.anything())
  expect(stopTrack).toHaveBeenCalledTimes(1)
  expect(screen.getByText('语音：录音.webm')).toBeInTheDocument()
  expect(screen.getByLabelText('问题')).toHaveValue('')
  await user.click(screen.getByRole('button',{name:'重试这条消息'}))
  expect(await screen.findByText('收到录音')).toBeInTheDocument()
  expect(runHarnessStream).toHaveBeenNthCalledWith(2,payload,expect.anything())
})

it('sends attachment and audio in one authorized turn and only applies checked suggestions',async()=>{
  const user=userEvent.setup(),onApply=vi.fn()
  runHarnessStream.mockResolvedValue({project_id:7,answer_mode:'ai',answer:'核对后确认',voice_mode:'multimodal',
    transcript:'预计人数 1200 人',attachment:{name:'项目.txt'},suggestions:[
      {field:'expected_attendance',value:1200,evidence:'预计人数 1200 人'},{field:'city',value:'杭州',evidence:'意向城市杭州'}]})
  render(<HarnessChat projectId={7} onApply={onApply}/>)
  await user.upload(screen.getByLabelText('选择附件'),new File(['内容'],'项目.txt',{type:'text/plain'}))
  await user.upload(screen.getByLabelText('选择语音'),new File(['sample'],'录音.wav',{type:'audio/wav'}))
  await user.click(screen.getByRole('button',{name:'发送'}))
  expect(await screen.findByText(/多模态语音分析/)).toBeInTheDocument()
  expect(runHarnessStream).toHaveBeenCalledWith(expect.objectContaining({project_id:7,attachment:expect.objectContaining({name:'项目.txt'}),audio:expect.objectContaining({name:'录音.wav'})}),expect.anything())
  expect(onApply).not.toHaveBeenCalled()
  await user.click(screen.getByRole('checkbox',{name:/预计人数/}))
  await user.click(screen.getByRole('button',{name:'回填测算'}))
  expect(onApply).toHaveBeenCalledWith('finance',{expected_attendance:'1200'})
})

it('clears the composer immediately and makes an unavailable answer retryable from history',async()=>{
  const user=userEvent.setup()
  runHarnessStream.mockResolvedValue({project_id:7,answer_mode:'unavailable',answer:'模型不可用'})
  render(<HarnessChat projectId={7}/>)
  await user.type(screen.getByLabelText('问题'),'保留这条问题')
  await user.click(screen.getByRole('button',{name:'发送'}))
  await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('可重试'))
  expect(screen.getByLabelText('问题')).toHaveValue('')
  expect(screen.getByText(/保留这条问题/)).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'重试这条消息'})).toBeEnabled()
})

it('validates dropped attachments and allows removing an accepted file',async()=>{
  const user=userEvent.setup()
  render(<HarnessChat projectId={7}/>)
  const zone=screen.getByText(/拖入文件到这里/)
  fireEvent.drop(zone,{dataTransfer:{files:[new File(['x'],'未知.exe')]}})
  expect(screen.getByRole('alert')).toHaveTextContent('不支持此文件格式')
  fireEvent.drop(zone,{dataTransfer:{files:[new File(['内容'],'核验.txt')]}})
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByText('附件：核验.txt')).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'发送'})).toBeEnabled()
  await user.click(screen.getByRole('button',{name:'移除附件'}))
  expect(screen.getByRole('button',{name:'发送'})).toBeDisabled()
})

it('renders progress before the final response, and stopping discards a late response',async()=>{
  const user=userEvent.setup()
  let finish
  runHarnessStream.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
  render(<HarnessChat projectId={7}/>)
  await user.type(screen.getByLabelText('问题'),'查询当前项目')
  await user.click(screen.getByRole('button',{name:'发送'}))
  await waitFor(()=>expect(runHarnessStream).toHaveBeenCalled())
  expect(screen.getByLabelText('问题')).toHaveValue('')
  expect(screen.getByText(/查询当前项目/)).toBeInTheDocument()
  const { signal,onProgress }=runHarnessStream.mock.calls[0][1]
  act(()=>{onProgress({type:'progress',message:'读取已授权资料'});onProgress({type:'tool',message:'调用场馆接口'})})
  expect(screen.getByText('执行进度')).toBeInTheDocument()
  expect(screen.getByText(/调用场馆接口/)).toBeInTheDocument()
  await user.click(screen.getByRole('button',{name:'停止'}))
  expect(signal.aborted).toBe(true)
  expect(screen.getByLabelText('问题')).toHaveValue('')
  expect(screen.getByRole('button',{name:'重试这条消息'})).toBeEnabled()
  await act(async()=>finish({project_id:7,answer_mode:'ai',answer:'已停止后返回'}))
  expect(screen.queryByText('已停止后返回')).not.toBeInTheDocument()
})
