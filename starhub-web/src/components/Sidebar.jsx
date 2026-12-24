import { useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'

import { BrandMark, NavIcon } from './icons'
import { adminDestination, navigationByRole } from '../roleConfig'

const artistSections = {
  A01: '/', A02: '/performer/opportunities', A03: '/workbench/A07',
  A04: '/workbench/A07', A06: '/performer/community', A07: '/workbench/A07',
  A08: '/performer/community', A09: '/performer/community',
  A10: '/performer/opportunities', A10D: '/performer/opportunities',
  A11: '/', A12: '/performer/community', A12a: '/performer/community',
  A12b: '/performer/community', A12c: '/performer/community', A12d: '/performer/community',
  A13: '/performer/opportunities', A14: '/performer/opportunities',
  A15: '/performer/opportunities', A16: '/performer/opportunities',
  '/performer/profile': '/performer/community',
}
export default function Sidebar({ role, canManageUsers = false }) {
  const [collapsed,setCollapsed]=useState(()=>{try{return localStorage.getItem('starhub-nav-collapsed')==='1'}catch{return false}})
  function toggle(){
    const value=!collapsed
    setCollapsed(value)
    try{localStorage.setItem('starhub-nav-collapsed',value?'1':'0')}catch{/* storage is optional */}
  }
  const activeRole = canManageUsers ? 'Admin' : role
  const path = useLocation().pathname.replace(/\/+$/, '') || '/'
  const code = path.split('/workbench/')[1]
  const investorSection=activeRole==='Investor' && ({I01:'/',I08:'/',I02:'/investment/projects',I03:'/collaboration',I04:'/collaboration',I07:'/investment/returns',I07a:'/investment/returns',I09:'/investment/safeguards',I09D:'/investment/safeguards',I10:'/',I11:'/'}[code])
  const artistSection = activeRole === 'Artist' && artistSections[code || path]
  const parent=artistSection||investorSection||(activeRole==='Admin' && adminDestination(path)?.to)
  const items = navigationByRole[activeRole] || navigationByRole.Audience
  const renderLink = (item) => (
    parent===item.to ? <Link key={item.to} className="sidebar-link active" aria-label={item.label} title={collapsed?item.label:undefined} aria-current="page" to={item.to}><span className="sidebar-link-icon" aria-hidden="true"><NavIcon to={item.to} role={activeRole} size={20}/></span><span>{item.label}</span></Link> :
    <NavLink
      key={item.to}
      aria-label={item.label} title={collapsed?item.label:undefined}
      className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
      end={item.to === '/'}
      to={item.to}
    >
      <span className="sidebar-link-icon" aria-hidden="true"><NavIcon to={item.to} role={activeRole} size={20} /></span>
      <span>{item.label}</span>
    </NavLink>
  )

  return (
    <>
      <aside className="app-sidebar" data-collapsed={collapsed}>
        <div className="sidebar-brand">
          <BrandMark />
          <span>
            <strong>锐音场</strong>
            <small>{activeRole==='Admin'?'root 管理员工作区':activeRole==='Investor'?'资方工作区':'演出决策工作台'}</small>
          </span>
        </div>

        <div className="sidebar-controls"><div className="sidebar-section-label">工作空间</div>
          <button type="button" className="sidebar-toggle" onClick={toggle} aria-controls="workspace-navigation" aria-expanded={!collapsed} aria-label={collapsed?'展开侧栏':'收起侧栏'} title={collapsed?'展开侧栏':'收起侧栏'}>
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="2" y="3" width="16" height="14" rx="3"/><path d="M7 3v14"/><path d={collapsed?'m10 7 3 3-3 3':'m14 7-3 3 3 3'}/></svg>
          </button></div>
        <nav id="workspace-navigation" className="sidebar-nav" aria-label="主导航">
          {items.map(renderLink)}
        </nav>

      </aside>

      <nav className="mobile-tabbar" aria-label="移动端主导航">
        {items.map((item) => parent === item.to ? (
          <Link key={item.to} className="mobile-tab active" aria-current="page" to={item.to}>
            <span className="mobile-tab-icon" aria-hidden="true"><NavIcon to={item.to} role={activeRole} size={20} /></span>
            <span>{item.short || item.label}</span>
          </Link>
        ) : (
          <NavLink
            key={item.to}
            className={({ isActive }) => `mobile-tab${isActive ? ' active' : ''}`}
            end={item.to === '/'}
            to={item.to}
          >
            <span className="mobile-tab-icon" aria-hidden="true"><NavIcon to={item.to} role={activeRole} size={20} /></span>
            <span>{item.short || item.label}</span>
          </NavLink>
        ))}
      </nav>
    </>
  )
}
