import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import ArtistEntry from './ArtistEntry'
import api from '../api'

vi.mock('../api',()=>({default:{get:vi.fn(),post:vi.fn()}}))
afterEach(()=>{cleanup();localStorage.clear();vi.clearAllMocks()})
function Entry(){const {code}=useParams();return <ArtistEntry code={code} scope="1:2:Artist"/>}
function mount(path){render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/workbench/:code" element={<Entry/>}/></Routes></MemoryRouter>)}

it('resumes a private draft and saves a card without sharing a work',async()=>{
  api.get.mockResolvedValue({data:{data:null}})
  api.post.mockResolvedValue({data:{data:{revision:1}}})
  localStorage.setItem('ruiyin:artist-entry:1:2:Artist',JSON.stringify({name:'阿南',city:'成都',format:'独唱',resume:'A12c'}))
  mount('/workbench/A11')
  await userEvent.click(screen.getByRole('link',{name:'继续填写名片'}))
  await userEvent.click(await screen.findByRole('button',{name:'跳过，先完成名片'}))
  await userEvent.click(await screen.findByRole('button',{name:'保存名片，去找机会'}))
  expect(api.post).toHaveBeenCalledWith('/artist-entry/card',expect.objectContaining({
    card:{name:'阿南',city:'成都',format:'独唱',work_url:null},revision:null,
  }),expect.anything())
  expect(await screen.findByRole('heading',{name:'正在招募'})).toBeInTheDocument()
})
it('shows the empty opportunity state when there are no public records',async()=>{
  api.get.mockResolvedValue({data:{data:[]}})
  mount('/workbench/A13')
  expect(await screen.findByText('暂无记录')).toBeInTheDocument()
  expect(screen.queryByRole('link',{name:'查看招募条件'})).not.toBeInTheDocument()
})
