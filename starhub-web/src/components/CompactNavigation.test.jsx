import {afterEach,it,expect} from 'vitest'
import {render,screen,cleanup,within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import Sidebar from './Sidebar'
import {readFileSync} from 'node:fs'
const compactStyles=readFileSync('src/compact.css','utf8')
let style
afterEach(()=>{cleanup();style?.remove()})
it.each(['Admin','Organizer','Brand','Government','Audience','Investor','Artist'])('keeps %s function rows at a fixed height without grid stretching',role=>{
  style=document.createElement('style');style.textContent=compactStyles;document.head.append(style)
  render(<MemoryRouter><div className="app-shell"><Sidebar role={role}/></div></MemoryRouter>)
  const nav=screen.getByRole('navigation',{name:'主导航'})
  expect(getComputedStyle(nav).display).toBe('flex')
  expect(getComputedStyle(nav).flexDirection).toBe('column')
  expect(getComputedStyle(nav).justifyContent).toBe('flex-start')
  for(const link of within(nav).getAllByRole('link')) {
    expect(getComputedStyle(link).height).toBe('38px')
    expect(getComputedStyle(link).flexGrow).toBe('0')
    expect(getComputedStyle(link).flexShrink).toBe('0')
  }
})
