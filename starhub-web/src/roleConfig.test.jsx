import { expect, it } from 'vitest'
import { adminDestination, canAccessRoute, navigationByRole, roleFromUser } from './roleConfig'
import boards from './pen/manifest.json'

it('assigns every root Pen page to one canonical section',()=>{
 for(const b of boards.web.filter(b=>['H','AD'].includes(b.role))){
  const target=adminDestination('/workbench/'+b.code+'/')
  expect(target?.to).toBe(['AD01','AD04'].includes(b.code)?'/users':b.code==='AD03'?'/admin/project-grants':'/admin/data')
 }
 expect(adminDestination('/workbench/AD999')).toBeNull()
 expect(adminDestination('/workbench/AD03/more')).toBeNull()
})

it('allows Pen artist boards and rejects unrelated standalone pages', () => {
  for (const route of ['/performer/profile', '/workbench/A07', '/workbench/A12a', '/workbench/A16']) {
    expect(canAccessRoute('Artist', route)).toBe(true)
  }
  for (const route of ['/preferences', '/generate', '/collaboration', '/show/1', '/workbench/B01', '/workbench/A01/extra']) {
    expect(canAccessRoute('Artist', route)).toBe(false)
  }
  expect(canAccessRoute('Organizer','/generate')).toBe(true)
})

it('allows only dedicated admin tools for root and rejects business deep links', () => {
  expect(navigationByRole.Admin.map(i => i.to)).toEqual(['/users', '/admin/project-grants', '/admin/data'])
  expect(canAccessRoute('Admin', '/admin/project-grants')).toBe(true)
  expect(canAccessRoute('Admin', '/admin/data')).toBe(true)
  for (const path of ['/', '/collaboration', '/preferences', '/artist',
    '/generate', '/operations/projects', '/projects/1', '/show/1']) {
    expect(canAccessRoute('Admin', path)).toBe(false)
  }
})

it('derives the role from the actual account and recognizes all seven roles', () => {
  expect(roleFromUser({ group_code: 'root', role: 'Audience' })).toBe('Admin')
  for (const role of ['Organizer', 'Brand', 'Government', 'Audience', 'Investor', 'Artist']) expect(roleFromUser({ group_code: role })).toBe(role)
})
it('only grants dedicated routes to the role that owns them', () => {
  for (const [role, items] of Object.entries(navigationByRole)) {
    for (const item of items) expect(canAccessRoute(role, item.to)).toBe(true)
    if (role !== 'Admin') expect(canAccessRoute(role, '/admin/project-grants')).toBe(false)
  }
  for (const role of ['Audience', 'Brand', 'Government', 'Investor', 'Artist']) {
    expect(canAccessRoute(role, '/projects/1')).toBe(false)
    expect(canAccessRoute(role, '/operations/projects')).toBe(false)
    expect(canAccessRoute(role, '/users')).toBe(false)
  }
  expect(canAccessRoute('Brand', '/city/review')).toBe(false)
  expect(canAccessRoute('Audience', '/generate')).toBe(false)
  expect(canAccessRoute('Artist', '/artist')).toBe(false)
})
it('provides an audience-only regional demand navigation entry', () => {
  expect(navigationByRole.Audience).toContainEqual({ to: '/audience/demand', label: '地区呼声榜', short: '呼声' })
  expect(canAccessRoute('Audience', '/audience/demand')).toBe(true)
  for (const role of ['Admin', 'Organizer', 'Brand', 'Government', 'Investor', 'Artist']) {
    expect(canAccessRoute(role, '/audience/demand')).toBe(false)
  }
})
