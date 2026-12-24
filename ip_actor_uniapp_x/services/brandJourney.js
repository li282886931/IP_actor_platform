// Shortcuts and evidence filters use existing authorized projects and server actions.
export const brandShortcuts = [
  ['BR02', '找合作候选', '先看城市、档期、报价和已共享权益'],
  ['BR04', '跟进需求', '看已发送的需求和主办方回复'],
  ['BR05', '核对交付', '看交付凭证和需要我处理的事项', 'BR11'],
]

export const brandRightsFilters = [['all','全部'], ['mine','待我处理'], ['supplement','待补件'], ['accepted','已验收']]

export function filterBrandRights(items, filter) {
  return items.filter(item => item.kind === 'rights' && item.status !== 'draft' && (
    filter === 'all' ||
    (filter === 'mine' && !['accepted','withdrawn','declined','disputed'].includes(item.status)
      && Array.isArray(item.actions) && item.actions.length > 0) ||
    (filter === 'supplement' && item.status === 'needs_more') ||
    (filter === 'accepted' && item.status === 'accepted')
  ))
}
