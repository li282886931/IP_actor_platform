import { useEffect, useState } from 'react'
import { loadErrorMessage } from '../utils/loadErrorMessage'

export function useWorkspace(load) {
  const [state, setState] = useState({ status: 'loading', data: null })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setState({ status: 'loading', data: null })
    load().then(response => {
      if (active) setState({ status: 'success', data: response.data.data })
    }).catch((error) => {
      if (active) setState({ status: 'error', data: null, message: loadErrorMessage(error, '工作台') })
    })
    return () => { active = false }
  }, [load, attempt])
  return { ...state, retry: () => setAttempt(value => value + 1) }
}

export function WorkspaceState({ status, retry, message }) {
  return <div className={`state-panel${status === 'error' ? ' error' : ''}`} role="status">
    {status === 'error' ? <><strong>{message || '工作台加载失败，请重试。'}</strong>
      <button className="button button-secondary" onClick={retry}>重试</button></> : '正在加载专属工作台…'}
  </div>
}

export const projectStatus = value => ({
  draft: '草稿', pending: '待评审', approved: '已通过', active: '进行中',
  completed: '已完成', rejected: '未通过', cancelled: '已取消',
  pending_confirmation: '待确认推进', advance: '推进', hold: '暂缓', abandon: '放弃',
}[value] || '待确认')
export const money = value => typeof value === 'number' && Number.isFinite(value)
  ? `¥${value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}` : '待补齐'
