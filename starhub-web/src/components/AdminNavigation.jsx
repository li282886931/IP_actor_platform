import {Link} from 'react-router-dom'
import {navigationByRole} from '../roleConfig'
import './adminNavigation.css'

const hints=['维护账号','配置职责','核对来源']
export default function AdminNavigation({section}){
  return <nav className="root-module-nav" aria-label="账号与数据管理">
    {navigationByRole.Admin.map(({to,label},i)=><Link key={to} to={to}
      aria-current={section.to===to?'location':undefined}>
      <strong>{i+1} {label}</strong><small>{hints[i]}</small>
    </Link>)}
  </nav>
}
