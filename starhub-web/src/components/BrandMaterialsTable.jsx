import './BrandMaterialsTable.css'

const headers = ['类别', '资料名称', '来源', '核验状态', '文件或网页']
const filePath = /\.(?:pdf|docx?|xlsx?|pptx?|csv|zip|txt|rtf|png|jpe?g)$/i

function sourceInfo(value) {
  const source = String(value || '').trim()
  if (/^budget-import:/i.test(source)) return {label: '预算表导入'}
  if (/^market-dossier:/i.test(source)) return {label: '市场资料导入'}
  if (/^https?:\/\//i.test(source)) {
    try {
      const url = new URL(source)
      if (!url.username && !url.password) {
        const isFile = filePath.test(url.pathname)
        return {label: url.hostname, url: url.href, linkText: isFile ? '下载原文件' : '查看来源网页', isFile}
      }
    } catch { /* Incomplete addresses are not links. */ }
    return {label: '来源地址待核验'}
  }
  if (/^[\w+.-]+:|^[a-f\d]{32,}$/i.test(source)) return {label: '导入记录'}
  return {label: source || '来源待补齐'}
}

export default function BrandMaterialsTable({facts = [], projectName}) {
  const rows = facts.map(f => {
    const title = (f.title || '').trim()
    const parts = title.match(/^([^｜|]+)[｜|](.+)$/)
    return {id:f.id, category:parts?.[1].trim() || '项目资料', name:parts?.[2].trim() || title || '未命名资料',
      source:sourceInfo(f.source), status:f.status === 'verified' ? '已核验' : '待核验'}
  })
  const csvCell = value => {
    const text = String(value)
    return '"' + (/^\s*[=+@-]|^[\t\r\n]/.test(text) ? "'" : '') + text.replaceAll('"','""') + '"'
  }
  const csv = [headers, ...rows.map(r => [r.category,r.name,r.source.label,r.status,r.source.url || '暂无原文件'])]
    .map(row => row.map(csvCell).join(',')).join('\r\n')
  return <section className="brand-materials" aria-label="资料与来源">
    <div className="brand-materials-heading"><h4>资料与来源</h4>
      {rows.length > 0 && <a download={(projectName || '项目')+'-资料清单.csv'} href={'data:text/csv;charset=utf-8,'+encodeURIComponent('\uFEFF'+csv)}>下载资料清单（CSV）</a>}</div>
    {!rows.length ? <p className="role-muted">暂无记录</p> : <>
      <p className="role-muted">共 {rows.length} 条。待核验表示资料已登记，尚未确认。</p>
      <div className="brand-materials-scroll" tabIndex={0} role="region" aria-label="项目资料表格">
        <table aria-label="项目资料清单"><thead><tr>{headers.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{rows.map(r=><tr key={r.id}><td>{r.category}</td><th scope="row">{r.name}</th>
            <td>{r.source.label}</td><td>{r.status}</td><td>{r.source.url ? <a href={r.source.url} download={r.source.isFile || undefined} target="_blank" rel="noopener noreferrer">{r.source.linkText}</a> : <span className="role-muted">暂无原文件</span>}</td></tr>)}</tbody>
        </table>
      </div></>}
  </section>
}
