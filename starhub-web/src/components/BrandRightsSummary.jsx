import { statusText } from '../pages/collaborationSupport'

export function RightsChecklist({ items = [] }) {
  if (!items.length) return <p className="role-muted">暂无交付清单记录</p>
  return <div className="users-scroll" role="region" aria-label="权益交付清单" tabIndex={0}>
    <table className="users-table" aria-label="权益交付清单">
      <thead><tr>{['交付项','位置','数量','次数','日期'].map(name => <th scope="col" key={name}>{name}</th>)}</tr></thead>
      <tbody>{items.map((item,index) => <tr key={index}><th scope="row">{item.name}</th><td>{item.placement || '—'}</td>
        <td>{item.quantity}</td><td>{item.frequency}</td><td>{item.delivery_date}</td></tr>)}</tbody>
    </table>
  </div>
}

export default function BrandRightsSummary({ rights }) {
  return <section><h4>合作权益与交付</h4>{!rights.length && <p className="role-muted">暂无记录</p>}
    {rights.map(item => <div key={item.id}>
      <p><strong>{item.title}</strong> · {item.rights_type || '类型待确认'} · {item.amount == null ? '暂无报价' : `${item.amount} 元`}
        {' · '}{statusText[item.status] || '待确认'}</p>
      <RightsChecklist items={item.checklist || []} />
    </div>)}
  </section>
}
