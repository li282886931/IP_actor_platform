import penManifest from './pen/manifest.json'
import { canVisit } from '../../ip_actor_uniapp_x/services/domain'
const item = (to, label, short) => ({ to, label, short })
export const roleMeta = {
  Admin: { label: 'root 管理员', title: '创建角色账号', desc: '为主办方、品牌方、政府／文旅、观众、资方和艺人创建账号' },
  Organizer: { label: '主办方', title: '主办方经营工作台', desc: '围绕项目落地、执行待办与经营决策开展工作' },
  Brand: { label: '品牌方', title: '品牌合作工作台', desc: '评估受众匹配、合作目标与交付证据' },
  Government: { label: '政府 / 文旅', title: '城市文旅工作台', desc: '查看属地项目、安全材料与文旅成效核验' },
  Audience: { label: '观众', title: '我的现场', desc: '发现演出，查看属于自己的预约登记' },
  Investor: { label: '资方', title: '资方工作台', desc: '评估项目价值、资金缺口与投资风险' },
  Artist: { label: '艺人', title: '艺人工作台', desc: '查看演出邀约、履约任务与作品动态' },
}
export const navigationByRole = {
  Admin: [item('/users', '创建角色账号', '创建账号'), item('/admin/project-grants', '项目授权', '项目授权'), item('/admin/data', '数据接入', '数据接入')],
  Organizer: [item('/', '经营工作台', '首页'), item('/operations/projects', '项目运营', '项目'), item('/operations/tasks', '执行待办', '待办'), item('/operations/surveys', '调查问卷', '问卷'), item('/artist', '艺人智策', '艺人'), item('/generate', 'AI 宣发', '宣发')],
  Brand: [item('/', '品牌工作台', '首页'), item('/partnership/evidence', '合作候选与证据', '证据'), item('/partnership/audience', '受众洞察', '受众'), item('/generate', 'AI 品宣', '品宣')],
  Government: [item('/', '城市工作台', '首页'), item('/city/projects', '城市项目', '项目'), item('/city/review', '审批与安全', '核验'), item('/city/impact', '文旅成效', '成效'), item('/generate', '城市宣发', '宣发')],
  Audience: [item('/', '我的现场', '首页'), item('/audience/discover', '演出发现', '发现'), item('/audience/demand', '地区呼声榜', '呼声'), item('/audience/reservations', '我的预约', '预约'), item('/artist', '艺人查询', '艺人')],
  Investor: [item('/', '资方工作台', '首页'), item('/investment/projects', '项目评估', '项目'), item('/investment/safeguards', '资金与风险', '资金风险'), item('/artist', '市场与艺人', '艺人')],
  Artist: [item('/', '艺人工作台', '首页'), item('/workbench/A07', '艺人履约协作', '协作'), item('/performer/opportunities', '演出机会', '机会'), item('/performer/community', '动态与成长', '动态')],
}
const collaborationLabels = { Admin: '授权与异常协作', Organizer: '项目执行协作', Brand: '品牌合作协作', Government: '材料核验协作', Investor: '投资评估协作', Artist: '艺人履约协作', Audience: '收藏与预约' }
const decisionNavigation = {
  Organizer: [item('/operations/decision', '决策风控', '风控'), item('/operations/review', '复盘与增量', '复盘')],
  Brand: [item('/partnership/valuation', '品牌权益与效果', '权益')],
  Investor: [item('/investment/returns', '回报与止损', '回报')],
  Government: [item('/city/assets', '资产与文旅成效', '资产')],
  Audience: [item('/audience/plan', '年度观演计划', '计划')],
}
Object.entries(navigationByRole).forEach(([role, entries]) => {
  if (role === 'Admin' || role === 'Artist') return
  entries.splice(1, 0, item('/collaboration', collaborationLabels[role], '协作'))
  entries.push(...decisionNavigation[role])
  if (role !== 'Audience' && role !== 'Artist') entries.push(item('/calendar', '日历与风险监测', '日历'))
  entries.push(item('/preferences', '个人关注', '关注'))
})
const artistSecondary = {
  '/performer/profile': '我的资料',
}
export const routeTitles = { ...artistSecondary, ...Object.fromEntries(Object.values(navigationByRole).flat().filter(i => i.to !== '/').map(i => [i.to, i.label])), '/collaboration': '角色协作', '/preferences': '个人关注' }
export function roleFromUser(user) {
  if (!user) return null
  if (user.group_code === 'root' || user.account === 'root' || user.can_manage_users) return 'Admin'
  const value = user.group_code || user.role
  return roleMeta[value] ? value : null
}
export function canAccessRoute(role, path) {
  path=path.replace(/\/+$/,'')||'/'
  if (role === 'Artist') {
    const artistCode = /^\/workbench\/(A\d+[a-zA-Z]?)$/.exec(path)?.[1]
    return Object.hasOwn(artistSecondary, path) || navigationByRole.Artist.some(i=>i.to===path)
      || (artistCode ? canVisit(penManifest.web.find(p=>p.code===artistCode), {group_code:role}) : false)
  }
  if(role==='Brand' && path==='/partnership/opportunities')return true
  if(path==='/admin/recruitment')return role==='Admin'
  if (path.startsWith('/workbench/')) return canVisit(penManifest.web.find(p => p.code === path.split('/')[2]), { group_code: role })
  if (navigationByRole[role]?.some(i => i.to === path)) return true
  if (role === 'Admin') return false
  if (/^\/operations\/surveys\/[^/]+\/?$/.test(path)) return role === 'Organizer'
  if (/^\/show\/[^/]+$/.test(path)) return true
  if (/^\/projects\/[^/]+$/.test(path)) return role === 'Organizer'
  return false
}

// Map every registered admin board to its parent, without granting access to it.
export function adminDestination(path) {
  const clean=path.replace(/\/+$/,'')||'/'
  if(clean==='/admin/recruitment')return item('/admin/project-grants','项目授权','项目授权')
  const primary=navigationByRole.Admin.find(i=>i.to===clean)
  if(primary)return primary
  const match=/^\/workbench\/((?:AD|H)\d+[a-zA-Z]*)$/.exec(clean)
  if(!match||!penManifest.web.some(p=>p.code===match[1]))return null
  const target=['AD01','AD04'].includes(match[1])?'/users':match[1]==='AD03'?'/admin/project-grants':'/admin/data'
  return navigationByRole.Admin.find(i=>i.to===target)
}
