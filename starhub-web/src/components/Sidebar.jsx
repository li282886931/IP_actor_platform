import { NavLink } from 'react-router-dom'
import { useState } from 'react'

import { BrandMark, NavIcon } from './icons'
import { navigationByRole } from '../roleConfig'
import penManifest from '../pen/manifest.json'
import { canVisit } from '../../../ip_actor_uniapp_x/services/domain'

export default function Sidebar({ role, canManageUsers = false }) {
  const [keyword, setKeyword] = useState('')
  const [fullMenu, setFullMenu] = useState(false)
  const items = navigationByRole[canManageUsers ? 'Admin' : role] || navigationByRole.C
  const pages = penManifest.web.filter(p => canVisit(p, { group_code: canManageUsers ? 'Admin' : role }) && !/D$|F\d+$|V\d+$/.test(p.code) && p.title.includes(keyword))
  const renderLink = (item) => (
    <NavLink
      key={item.to}
      className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
      end={item.to === '/'}
      to={item.to}
    >
      <span className="sidebar-link-icon" aria-hidden="true"><NavIcon to={item.to} size={20} /></span>
      <span>{item.label}</span>
    </NavLink>
  )

  return (
    <>
      <aside className="app-sidebar">
        <div className="sidebar-brand">
          <BrandMark />
          <span>
            <strong>锐音场</strong>
            <small>演出决策工作台</small>
          </span>
        </div>

        <div className="sidebar-section-label">工作空间</div>
        <nav className="sidebar-nav" aria-label="主导航">
          {items.map(renderLink)}
          <details className="sidebar-pen-menu" onToggle={e => setFullMenu(e.currentTarget.open)}>
            <summary>完整工作区</summary>
            <input aria-label="搜索工作区页面" placeholder="搜索页面" value={keyword} onChange={e => setKeyword(e.target.value)} />
            {fullMenu && pages.map(page => <NavLink key={page.id} to={'/workbench/' + page.code}>{page.title}</NavLink>)}
          </details>
        </nav>

      </aside>

      <nav className="mobile-tabbar" aria-label="移动端主导航">
        {items.map((item) => (
          <NavLink
            key={item.to}
            className={({ isActive }) => `mobile-tab${isActive ? ' active' : ''}`}
            end={item.to === '/'}
            to={item.to}
          >
            <span className="mobile-tab-icon" aria-hidden="true"><NavIcon to={item.to} size={20} /></span>
            <span>{item.short || item.label}</span>
          </NavLink>
        ))}
      </nav>
    </>
  )
}
