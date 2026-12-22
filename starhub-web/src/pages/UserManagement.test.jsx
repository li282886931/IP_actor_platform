import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import UserManagement from './UserManagement'
import { createUser, deleteUser, listUsers, updateUser, searchArtist } from '../api'

vi.mock('../api', () => ({
  searchArtist: vi.fn().mockResolvedValue({ data: { data: [{ id: 9, name: '艺人甲' }] } }),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  listUsers: vi.fn(),
  updateUser: vi.fn(),
}))

describe('UserManagement', () => {
  it('pages visible users and switches the selected account in the routed admin view', async () => {
    const rows = Array.from({length: 11}, (_, i) => ({
      id: i + 1, account: i ? 'member' + i : 'root', status: 'active'
    }))
    listUsers.mockResolvedValueOnce({data:{data:rows}})
    updateUser.mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({data:{data:{...rows[10], status:'disabled'}}})
      .mockResolvedValueOnce({data:{data:rows[10]}})
    render(<UserManagement currentUser={{account:'root'}} creationOnly />)
    await screen.findByText('11 个用户')
    expect(screen.getByRole('button', {name:'上一页'})).toBeDisabled()
    expect(screen.queryByRole('button', {name:'停用 root'})).toBeNull()
    expect(screen.queryByText('member10')).toBeNull()
    await userEvent.click(screen.getByRole('button', {name:'下一页'}))
    expect(screen.getByRole('button', {name:'下一页'})).toBeDisabled()
    expect(screen.getByText('第 2 / 2 页')).toBeInTheDocument()
    const stop = screen.getByRole('button', {name:'停用 member10'})
    await userEvent.click(stop)
    expect(await screen.findByRole('alert')).toHaveTextContent('状态切换失败，请重试')
    expect(screen.getByText('已启用')).toBeInTheDocument()
    await userEvent.click(stop)
    expect(updateUser).toHaveBeenCalledWith(11, {status:'disabled'})
    await userEvent.click(await screen.findByRole('button', {name:'启用 member10'}))
    expect(updateUser).toHaveBeenCalledWith(11, {status:'active'})
    expect(await screen.findByText('已启用')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', {name:'上一页'}))
    expect(screen.getByText('member9')).toBeInTheDocument()
  })
  it('shows a count only after the first request and renders disabled accounts', async () => {
    let complete
    listUsers.mockReturnValueOnce(new Promise(resolve => { complete = resolve }))
    render(<UserManagement currentUser={{ group_code: 'root' }} creationOnly />)
    expect(screen.queryByText('0 个用户')).not.toBeInTheDocument()
    complete({data:{data:[{id:2, account:'archived', status:'disabled'}]}})
    const table = await screen.findByRole('table', {name:'全部用户'})
    expect(within(table).getByText('已停用')).toBeInTheDocument()
    expect(screen.getByText('1 个用户')).toBeInTheDocument()
  })
  it('shows a neutral empty list instead of unavailable or a red error', async () => {
    listUsers.mockResolvedValue({ data: { data: [] } })
    render(<UserManagement currentUser={{ account: 'root' }} />)
    const empty = await screen.findByText('暂无记录')
    expect(empty).not.toHaveClass('error')
    expect(screen.queryByText(/不可用/)).not.toBeInTheDocument()
  })
  it('offers retry for a failed read and recovers the actual list', async () => {
    listUsers.mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ data: { data: [{ id: 8, account: 'recovered', group_code: 'B' }] } })
    render(<UserManagement currentUser={{ account: 'root' }} />)
    await screen.findByText('用户列表加载失败，请重试。')
    expect(screen.queryByText('暂无记录')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '重试加载用户' }))
    expect(await screen.findByText('recovered')).toBeInTheDocument()
  })
  it('does not disguise a server permission failure as an empty user list', async () => {
    listUsers.mockRejectedValueOnce({ response: { status: 403 } })
    render(<UserManagement currentUser={{ account: 'root' }} />)
    await screen.findByText('当前账号没有查看用户列表的权限，请联系管理员。')
    expect(screen.queryByText('暂无记录')).not.toBeInTheDocument()
  })
  it.each(['B', 'Brand', 'G', 'C', 'Investor', 'Artist'])('creates %s accounts without edit or delete controls in root mode', async group => {
    listUsers.mockResolvedValue({ data: { data: [{ id: 1, account: 'existing', group_code: 'B' }] } })
    createUser.mockResolvedValue({ data: { data: { id: 2, account: 'new_account', group_code: group } } })
    const user = userEvent.setup()
    render(<UserManagement currentUser={{ group_code: 'root' }} creationOnly />)
    expect(await screen.findByText('existing')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('用户组'), group)
    await user.type(screen.getByLabelText('用户账号'), 'new_account')
    await user.type(screen.getByLabelText('初始密码'), '123456')
    await user.click(screen.getByRole('button', { name: '添加用户' }))
    expect(await screen.findByText('new_account')).toBeInTheDocument()
    expect(createUser).toHaveBeenCalledWith(expect.objectContaining({ group_code: group }))
    expect(screen.queryByRole('button', { name: '修改' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '删除' })).not.toBeInTheDocument()
    expect(deleteUser).not.toHaveBeenCalled()
    expect(updateUser).not.toHaveBeenCalled()
  })
  it('creates an artist account with an explicit database binding', async () => {
    listUsers.mockResolvedValue({ data: { data: [] } })
    createUser.mockResolvedValue({ data: { data: { id: 20, account: 'performer', group_code: 'Artist', artist_id: 9 } } })
    const user = userEvent.setup()
    render(<UserManagement currentUser={{ group_code: 'root' }} />)
    await user.selectOptions(screen.getByLabelText('用户组'), 'Artist')
    const groupRow = screen.getByLabelText('用户组').closest('.user-group-submit-row')
    expect(within(groupRow).getByRole('button', {name:'添加用户'})).toHaveAttribute('type', 'submit')
    expect(within(groupRow).queryByLabelText('关联艺人')).toBeNull()
    await screen.findByRole('option', { name: '艺人甲（ID 9）' })
    await user.selectOptions(screen.getByLabelText('关联艺人'), '9')
    await user.type(screen.getByLabelText('用户账号'), 'performer')
    await user.type(screen.getByLabelText('初始密码'), '123456')
    await user.click(screen.getByRole('button', { name: '添加用户' }))
    await waitFor(() => expect(createUser).toHaveBeenCalledWith(expect.objectContaining({ group_code: 'Artist', artist_id: 9 })))
  })
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('keeps role descriptions independent and displays all roles in one accessible table', async () => {
    const user = userEvent.setup()
    listUsers.mockResolvedValue({
      data: {
        data: [
          { id: 1, account: 'b_user', name: '主办方用户', phone: '13800000000', group_code: 'B' },
          { id: 2, account: 'brand_user', name: '品牌用户', phone: '13800000001', group_code: 'Brand' },
          { id: 3, account: 'g_user', name: '文旅用户', phone: '13800000002', group_code: 'G' },
          { id: 4, account: 'c_user', name: '观众用户', phone: '13800000003', group_code: 'C' },
        ],
      },
    })

    render(<UserManagement currentUser={{ account: 'root', group_code: 'root' }} />)

    const groups = screen.getByLabelText('用户组说明')
    expect(within(groups).queryAllByRole('button')).toHaveLength(0)
    expect(within(groups).getByText('主办方')).toBeInTheDocument()
    expect(within(groups).queryByText('超级管理员')).not.toBeInTheDocument()
    const createForm = screen.getByRole('button', { name: '添加用户' }).closest('form')
    expect(createForm).toHaveClass('user-create-form')
    expect(createForm).not.toHaveClass('generator-form')

    expect(await screen.findByText('b_user')).toBeInTheDocument()
    expect(screen.getByText('13800000000')).toBeInTheDocument()
    expect(screen.getByText('brand_user')).toBeInTheDocument()
    expect(screen.getByText('g_user')).toBeInTheDocument()
    expect(screen.getByText('c_user')).toBeInTheDocument()
    expect(screen.getByLabelText('用户组')).toHaveValue('B')
    const table = screen.getByRole('table', { name: '全部用户' })
    expect(within(table).getAllByRole('row')).toHaveLength(5)
    expect(listUsers).toHaveBeenCalledWith(true)
    await user.selectOptions(screen.getByLabelText('用户组'), 'Brand')
    expect(screen.getByLabelText('用户组')).toHaveValue('Brand')
    expect(screen.getByText('b_user')).toBeInTheDocument()
    expect(screen.getByText('brand_user')).toBeInTheDocument()
    expect(screen.getByText('g_user')).toBeInTheDocument()
    expect(screen.getByText('c_user')).toBeInTheDocument()
  })

  it('creates and deletes users in the selected fixed user group', async () => {
    const user = userEvent.setup()
    listUsers.mockResolvedValue({ data: { data: [] } })
    createUser.mockResolvedValue({
      data: {
        data: { id: 5, account: 'brand_new', name: '新品牌用户', phone: '13900000000', group_code: 'Brand' },
      },
    })
    deleteUser.mockResolvedValue({ data: { data: { deleted: true } } })

    render(<UserManagement currentUser={{ account: 'root', group_code: 'root' }} />)

    await user.selectOptions(screen.getByLabelText('用户组'), 'Brand')
    await user.type(screen.getByLabelText('用户账号'), 'brand_new')
    await user.type(screen.getByLabelText('用户姓名'), '新品牌用户')
    await user.type(screen.getByLabelText('手机号'), '13900000000')
    await user.type(screen.getByLabelText('初始密码'), '123456')
    await user.click(screen.getByRole('button', { name: '添加用户' }))

    await waitFor(() => {
      expect(createUser).toHaveBeenCalledWith({
        account: 'brand_new',
        name: '新品牌用户',
        phone: '13900000000',
        password: '123456',
        group_code: 'Brand',
      })
    })
    expect(await screen.findByText('brand_new')).toBeInTheDocument()

    expect(screen.queryByRole('button', { name: '删除 brand_new' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '删除' }))
    expect(deleteUser).toHaveBeenCalledWith(5)
  })

  it('updates user name password and group from the user list', async () => {
    const user = userEvent.setup()
    listUsers.mockResolvedValue({
      data: {
        data: [
          { id: 6, account: 'brand_edit', name: '品牌用户', phone: '13700000000', group_code: 'Brand' },
        ],
      },
    })
    updateUser.mockResolvedValue({
      data: {
        data: { id: 6, account: 'brand_edit', name: '文旅用户', phone: '13600000000', group_code: 'G' },
      },
    })

    render(<UserManagement currentUser={{ account: 'root', group_code: 'root' }} />)

    expect(await screen.findByText('brand_edit')).toBeInTheDocument()

    expect(screen.queryByRole('button', { name: '修改 brand_edit' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '修改' }))
    await user.clear(screen.getByLabelText('编辑用户姓名'))
    await user.type(screen.getByLabelText('编辑用户姓名'), '文旅用户')
    await user.clear(screen.getByLabelText('编辑手机号'))
    await user.type(screen.getByLabelText('编辑手机号'), '13600000000')
    await user.type(screen.getByLabelText('新密码'), 'newpass123')
    await user.selectOptions(screen.getByLabelText('编辑用户组'), 'G')
    await user.click(screen.getByRole('button', { name: '保存修改' }))

    await waitFor(() => {
      expect(updateUser).toHaveBeenCalledWith(6, {
        name: '文旅用户',
        phone: '13600000000',
        password: 'newpass123',
        group_code: 'G',
      })
    })
    expect(await screen.findByText('文旅用户')).toBeInTheDocument()
  })
})
