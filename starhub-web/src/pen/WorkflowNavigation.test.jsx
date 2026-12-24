import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { afterEach, expect, it } from 'vitest'
import { ProjectSteps } from './ProjectOperations'
import { ArtistSteps } from './ArtistBoard'

afterEach(cleanup)
function Back() {
  const navigate = useNavigate()
  return <button onClick={() => navigate(-1)}>浏览器返回</button>
}
function ArtistRoute() {
  const {code} = useParams()
  return <ArtistSteps code={code}/>
}
function assertActive(name) {
  const steps = within(screen.getByRole('navigation'))
  const active = steps.getAllByRole('link').filter(link => link.getAttribute('aria-current') === 'step')
  expect(active).toEqual([steps.getByRole('link', {name})])
  return steps
}
it('highlights host destinations even outside the Pen route and restores selection on back', async () => {
  render(<MemoryRouter initialEntries={['/workbench/B04']}><Back/><Routes>
    <Route path="/workbench/:code" element={<ProjectSteps current={0}/>}/>
    <Route path="/artist" element={<ProjectSteps/>}/>
    <Route path="/operations/decision" element={<ProjectSteps/>}/>
  </Routes></MemoryRouter>)
  const nav = assertActive(/3 自检/)
  await userEvent.click(nav.getByRole('link',{name:/4 评分/}))
  assertActive(/4 评分/)
  await userEvent.click(screen.getByRole('button',{name:'浏览器返回'}))
  assertActive(/3 自检/)
})
it('distinguishes artist steps that open the same page and reads the URL on entry', async () => {
  render(<MemoryRouter initialEntries={['/workbench/A10?step=6']}><Back/><Routes>
    <Route path="/workbench/:code" element={<ArtistRoute/>}/>
  </Routes></MemoryRouter>)
  const nav = assertActive(/2 巡演机会/)
  await userEvent.click(nav.getByRole('link',{name:/4 履约交付/}))
  assertActive(/4 履约交付/)
  await userEvent.click(screen.getByRole('button',{name:'浏览器返回'}))
  assertActive(/2 巡演机会/)
})
