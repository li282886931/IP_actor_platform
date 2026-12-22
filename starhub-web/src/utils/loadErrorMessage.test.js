import { expect, it } from 'vitest'
import { loadErrorMessage } from './loadErrorMessage'

it('distinguishes authorization, session expiry and failed requests', () => {
  expect(loadErrorMessage({ response: { status: 403 } }, '用户列表')).toBe('当前账号没有查看用户列表的权限，请联系管理员。')
  expect(loadErrorMessage({ response: { status: 401 } }, '项目列表')).toBe('登录已失效，请重新登录后查看项目列表。')
  expect(loadErrorMessage(new Error('offline'), '工作台')).toBe('工作台加载失败，请重试。')
})
