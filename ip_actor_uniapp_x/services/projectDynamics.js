export function projectDynamics(rows) {
  const groups = [
    { key: 'assessment', label: '评估中', projects: [] },
    { key: 'initiation', label: '立项阶段', projects: [] },
    { key: 'completed', label: '已完成', projects: [] },
  ]
  for (const row of rows || []) {
    if (!row?.id || !row.name) continue
    if (['completed','closed'].includes(row.status)) groups[2].projects.push(row)
    else if (row.stage === 'initiation' && ['draft','pending_input','initiation'].includes(row.status)) groups[1].projects.push(row)
    else if (['approval','sponsorship','ticketing','execution','review'].includes(row.stage)
      || ['calculated','assessment','evaluating'].includes(row.status)) groups[0].projects.push(row)
    else if (row.stage === 'initiation') groups[1].projects.push(row)
  }
  return groups
}

export function activityText(projects) {
  return !projects.length ? '暂无记录' : projects.length === 1 ? projects[0].name :
    projects[0].name + ' 等 ' + projects.length + ' 项'
}
