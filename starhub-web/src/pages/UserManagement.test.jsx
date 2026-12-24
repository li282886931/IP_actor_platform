import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import UserManagement from './UserManagement'
import { createUser, deleteUser, listUsers, updateUser, searchArtist } from '../api'

vi.mock('../api', () => ({
  searchArtist: vi.fn().mockResolvedValue({ data: { code: 0, data: [{ id: 9, name: '艺人甲' }] } }),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  listUsers: vi.fn(),
  updateUser: vi.fn(),
}))

describe('UserManagement', () => {
  it('opens a portal dialog from one row action and submits only a changed name',async()=>{
    const account={id:6,account:'profile_edit',group_code:'Organizer',name:'原姓名',phone:'13800001111',status:'active'}
    listUsers.mockResolvedValueOnce({data:{data:[account]}})
    updateUser.mockResolvedValueOnce({data:{code:0,data:{...account,name:'新姓名'}}})
    const {container}=render(<UserManagement currentUser={{id:1,group_code:'root'}} creationOnly />)
    const action=await screen.findByRole('button',{name:'修改 profile_edit'})
    expect(within(screen.getByRole('row',{name:/profile_edit/})).getAllByRole('button',{name:/修改/})).toHaveLength(1)
    await userEvent.click(action)
    const dialog=screen.getByRole('dialog',{name:'修改用户'})
    expect(container).not.toContainElement(dialog)
    expect(within(dialog).queryByLabelText('确认新密码')).not.toBeInTheDocument()
    await userEvent.clear(within(dialog).getByLabelText('用户名'))
    await userEvent.type(within(dialog).getByLabelText('用户名'),'新姓名')
    await userEvent.click(within(dialog).getByRole('button',{name:'提交修改'}))
    expect(await screen.findByText('profile_edit 的用户信息已修改。')).toBeInTheDocument()
    expect(updateUser).toHaveBeenCalledWith(6,{name:'新姓名'})
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(action).toHaveFocus()
  })
  it('validates changed phone and preserves other fields when clearing a phone',async()=>{
    const account={id:6,account:'phone_edit',group_code:'Organizer',name:'姓名',phone:'13800001111'}
    listUsers.mockResolvedValueOnce({data:{data:[account]}})
    updateUser.mockResolvedValueOnce({data:{code:0,data:{...account,phone:''}}})
    render(<UserManagement currentUser={{id:1,group_code:'root'}} creationOnly />)
    await userEvent.click(await screen.findByRole('button',{name:'修改 phone_edit'}))
    const dialog=within(screen.getByRole('dialog'))
    await userEvent.clear(dialog.getByLabelText('手机号'));await userEvent.type(dialog.getByLabelText('手机号'),'123')
    await userEvent.click(dialog.getByRole('button',{name:'提交修改'}))
    expect(dialog.getByRole('alert')).toHaveTextContent('11 位手机号')
    expect(updateUser).not.toHaveBeenCalled()
    await userEvent.clear(dialog.getByLabelText('手机号'))
    await userEvent.click(dialog.getByRole('button',{name:'提交修改'}))
    await screen.findByText('phone_edit 的用户信息已修改。')
    expect(updateUser).toHaveBeenCalledWith(6,{phone:''})
  })
  it('prevents duplicate saves and escape closure while a save is pending',async()=>{
    const account={id:6,account:'pending_edit',group_code:'Organizer',name:'姓名'}
    listUsers.mockResolvedValueOnce({data:{data:[account]}})
    let resolve
    updateUser.mockImplementationOnce(()=>new Promise(r=>{resolve=r}))
    render(<UserManagement currentUser={{id:1,group_code:'root'}} creationOnly />)
    await userEvent.click(await screen.findByRole('button',{name:'修改 pending_edit'}))
    const dialog=within(screen.getByRole('dialog'))
    await userEvent.type(dialog.getByLabelText('用户名'),'更新')
    await userEvent.dblClick(dialog.getByRole('button',{name:'提交修改'}))
    expect(updateUser).toHaveBeenCalledTimes(1)
    expect(dialog.getByRole('button',{name:'取消'})).toBeDisabled()
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    resolve({data:{code:0,data:{...account,name:'姓名更新'}}})
    await screen.findByText('pending_edit 的用户信息已修改。')
  })
  it('cancels with escape, restores focus, and never writes unchanged values',async()=>{
    listUsers.mockResolvedValueOnce({data:{data:[{id:6,account:'cancel_edit',group_code:'Organizer'}]}})
    render(<UserManagement currentUser={{id:1,group_code:'root'}} creationOnly />)
    const action=await screen.findByRole('button',{name:'修改 cancel_edit'})
    await userEvent.click(action)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(action).toHaveFocus()
    expect(updateUser).not.toHaveBeenCalled()
  })
  it('changes only the selected account group and keeps the complete list', async () => {
    const rows=[{id:6,account:'group_edit',group_code:'Organizer',status:'active',phone:'13800001111'}, {id:7,account:'other',group_code:'Audience',status:'active'}]
    listUsers.mockResolvedValueOnce({data:{data:rows}})
    updateUser.mockResolvedValueOnce({data:{code:0,data:{...rows[0],group_code:'Investor',artist_id:null}}})
    render(<UserManagement currentUser={{id:1,group_code:'root'}} creationOnly compact />)
    await userEvent.click(await screen.findByRole('button',{name:'修改 group_edit'}))
    const form=within(screen.getByRole('dialog',{name:'修改用户'}))
    await userEvent.selectOptions(form.getByLabelText('用户组'),'Investor')
    await userEvent.click(form.getByRole('button',{name:'提交修改'}))
    expect(await screen.findByText('group_edit 的用户信息已修改。')).toBeInTheDocument()
    expect(updateUser).toHaveBeenCalledWith(6,{group_code:'Investor',artist_id:null})
    expect(within(screen.getByRole('row',{name:/group_edit/})).getByText('资方')).toBeInTheDocument()
    expect(screen.getByRole('row',{name:/other/})).toBeInTheDocument()
  })
  it.each([null,9])('allows switching to Artist with optional profile %s',async artistId=>{
    listUsers.mockResolvedValueOnce({data:{data:[{id:6,account:'artist_switch',group_code:'Organizer',status:'active'}]}})
    updateUser.mockResolvedValueOnce({data:{code:0,data:{id:6,account:'artist_switch',group_code:'Artist',artist_id:artistId,status:'active'}}})
    render(<UserManagement currentUser={{id:1,group_code:'root'}} creationOnly />)
    await userEvent.click(await screen.findByRole('button',{name:'修改 artist_switch'}))
    const form=within(screen.getByRole('dialog',{name:'修改用户'}))
    await userEvent.click(form.getByRole('button',{name:'提交修改'}))
    expect(form.getByRole('alert')).toHaveTextContent('请先修改需要更新的内容')
    await userEvent.selectOptions(form.getByLabelText('用户组'),'Artist')
    if (artistId) await userEvent.selectOptions(form.getByLabelText('关联艺人资料'),String(artistId))
    await userEvent.click(form.getByRole('button',{name:'提交修改'}))
    await screen.findByText('artist_switch 的用户信息已修改。')
    expect(updateUser).toHaveBeenCalledWith(6,{group_code:'Artist',artist_id:artistId})
  })
  it('keeps selection after a rejected group update and permits retry or cancel',async()=>{
    listUsers.mockResolvedValueOnce({data:{data:[{id:6,account:'retry_group',group_code:'Organizer',status:'active'}]}})
    updateUser.mockRejectedValueOnce({response:{status:403}})
    render(<UserManagement currentUser={{id:1,group_code:'root'}} creationOnly />)
    await userEvent.click(await screen.findByRole('button',{name:'修改 retry_group'}))
    const form=within(screen.getByRole('dialog',{name:'修改用户'}))
    await userEvent.selectOptions(form.getByLabelText('用户组'),'Government')
    await userEvent.click(form.getByRole('button',{name:'提交修改'}))
    expect(await form.findByRole('alert')).toHaveTextContent('缺少修改用户的权限')
    expect(form.getByLabelText('用户组')).toHaveValue('Government')
    await userEvent.click(form.getByRole('button',{name:'取消'}))
    expect(within(screen.getByRole('row',{name:/retry_group/})).getByText('主办方')).toBeInTheDocument()
  })
  it('protects administrator groups and does not claim success for malformed responses',async()=>{
    listUsers.mockResolvedValueOnce({data:{data:[{id:1,account:'root',group_code:'root',status:'active'},{id:6,account:'bad_group',group_code:'Organizer',status:'active'}]}})
    updateUser.mockResolvedValueOnce({data:{code:0,data:{id:7,group_code:'Brand'}}})
    render(<UserManagement currentUser={{id:1,group_code:'root'}} creationOnly />)
    await screen.findByRole('button',{name:'修改 root'})
    await userEvent.click(screen.getByRole('button',{name:'修改 root'}))
    expect(within(screen.getByRole('dialog')).getByLabelText('用户组')).toBeDisabled()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'取消'}))
    await userEvent.click(screen.getByRole('button',{name:'修改 bad_group'}))
    const form=within(screen.getByRole('dialog',{name:'修改用户'}))
    await userEvent.selectOptions(form.getByLabelText('用户组'),'Brand')
    await userEvent.click(form.getByRole('button',{name:'提交修改'}))
    expect(await form.findByRole('alert')).toHaveTextContent('用户修改失败')
    expect(screen.queryByText('bad_group 的用户组已修改为品牌方。')).not.toBeInTheDocument()
  })
  it('preserves filled profile fields and shows neutral blanks for absent values', async () => {
    listUsers.mockResolvedValueOnce({ data: { code: 0, data: [
      { id: 6, account: 'artist_one', name: '艺人甲', phone: '13800001111', group_code: 'Artist', artist_id: 9, status: 'active' },
      { id: 7, account: 'missing_profile', name: '', phone: '', group_code: 'unknown_role', status: 'unknown_status', artist_id: 15 },
    ] } })
    render(<UserManagement currentUser={{ group_code: 'root' }} creationOnly />)
    const complete = within(await screen.findByRole('row', { name: /artist_one/ }))
    expect(complete.getAllByRole('cell').slice(0, 5).map(cell => cell.textContent)).toEqual(['艺人甲', '艺人', '13800001111', '艺人甲', '已启用停用'])
    const missing = within(screen.getByRole('row', { name: /missing_profile/ }))
    expect(missing.getAllByRole('cell').slice(0, 5).map(cell => cell.textContent)).toEqual(['—', '—', '—', '—', '—'])
  })

  it('checks password confirmation and submits only the password for the selected account', async () => {
    listUsers.mockResolvedValueOnce({ data: { code: 0, data: [{ id: 6, account: 'brand_edit', status: 'active' }] } })
    updateUser.mockClear().mockResolvedValueOnce({ data: { code: 0, data: { id: 6, account: 'brand_edit' } } })
    render(<UserManagement currentUser={{ group_code: 'root' }} creationOnly />)
    await userEvent.click(await screen.findByRole('button', { name: '修改 brand_edit' }))
    const form = within(screen.getByRole('dialog', { name: '修改用户' }))
    await userEvent.type(form.getByLabelText('新密码'), 'newpass123')
    await userEvent.type(form.getByLabelText('确认新密码'), 'notthesame')
    await userEvent.click(form.getByRole('button', { name: '提交修改' }))
    expect(form.getByRole('alert')).toHaveTextContent('两次输入的密码不一致。')
    expect(updateUser).not.toHaveBeenCalled()
    await userEvent.clear(form.getByLabelText('确认新密码'))
    await userEvent.type(form.getByLabelText('确认新密码'), 'newpass123')
    await userEvent.click(form.getByRole('button', { name: '提交修改' }))
    expect(await screen.findByText('brand_edit 的用户信息已修改。')).toBeInTheDocument()
    expect(updateUser).toHaveBeenCalledTimes(1)
    expect(updateUser).toHaveBeenCalledWith(6, { password: 'newpass123' })
    expect(screen.queryByLabelText('确认新密码')).not.toBeInTheDocument()
  })

  it('keeps the compact Pen form and complete list without user-group explanation cards',async()=>{
    listUsers.mockResolvedValueOnce({data:{data:[{id:2,account:'业务账号',status:'active'}]}})
    const {container}=render(<UserManagement currentUser={{group_code:'root'}} creationOnly compact/>)
    expect(await screen.findByText('业务账号')).toBeInTheDocument()
    expect(screen.queryByLabelText('用户组说明')).not.toBeInTheDocument()
    expect(container.querySelector('.page-lead')).toBeNull()
    expect(container.querySelector('.pen-user-management .user-create-form')).toBeInTheDocument()
  })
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
    listUsers.mockResolvedValue({ data: { code: 0, data: [] } })
    render(<UserManagement currentUser={{ account: 'root' }} />)
    const empty = await screen.findByText('暂无记录')
    expect(empty).not.toHaveClass('error')
    expect(screen.queryByText(/不可用/)).not.toBeInTheDocument()
  })
  it('offers retry for a failed read and recovers the actual list', async () => {
    listUsers.mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ data: { code: 0, data: [{ id: 8, account: 'recovered', group_code: 'Organizer' }] } })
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
  it.each(['Organizer', 'Brand', 'Government', 'Audience', 'Investor', 'Artist'])('creates %s accounts without edit or delete controls in root mode', async group => {
    listUsers.mockResolvedValue({ data: { code: 0, data: [{ id: 1, account: 'existing', group_code: 'Organizer' }] } })
    createUser.mockResolvedValue({ data: { code: 0, data: { id: 2, account: 'new_account', group_code: group } } })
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
    listUsers.mockResolvedValue({ data: { code: 0, data: [] } })
    createUser.mockResolvedValue({ data: { code: 0, data: { id: 20, account: 'performer', group_code: 'Artist', artist_id: 9 } } })
    const user = userEvent.setup()
    render(<UserManagement currentUser={{ group_code: 'root' }} />)
    await user.selectOptions(screen.getByLabelText('用户组'), 'Artist')
    await screen.findByRole('option', { name: '艺人甲（ID 9）' })
    const button = screen.getByRole('button', { name: '添加用户' })
    expect(button).toHaveAttribute('type', 'submit')
    for (const field of ['用户组', '关联艺人']) {
      expect(screen.getByLabelText(field).compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    await user.selectOptions(screen.getByLabelText('关联艺人'), '9')
    await user.type(screen.getByLabelText('用户账号'), 'performer')
    await user.type(screen.getByLabelText('初始密码'), '123456')
    await user.click(button)
    await waitFor(() => expect(createUser).toHaveBeenCalledWith(expect.objectContaining({ group_code: 'Artist', artist_id: 9 })))
  })
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    updateUser.mockReset()
  })

  it('keeps role descriptions independent and displays all roles in one accessible table', async () => {
    const user = userEvent.setup()
    listUsers.mockResolvedValue({
      data: {
        code: 0, data: [
          { id: 1, account: 'b_user', name: '主办方用户', phone: '13800000000', group_code: 'Organizer' },
          { id: 2, account: 'brand_user', name: '品牌用户', phone: '13800000001', group_code: 'Brand' },
          { id: 3, account: 'g_user', name: '文旅用户', phone: '13800000002', group_code: 'Government' },
          { id: 4, account: 'c_user', name: '观众用户', phone: '13800000003', group_code: 'Audience' },
        ],
      },
    })

    render(<UserManagement currentUser={{ account: 'root', group_code: 'root' }} />)

    const groups = screen.getByLabelText('用户组说明')
    for (const [name, code] of [['主办方','Organizer'], ['政府 / 文旅','Government'], ['观众端','Audience']]) {
      expect(within(groups).getByText(name).parentElement.querySelector('span')).toHaveTextContent(code)
    }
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
    expect(screen.getByLabelText('用户组')).toHaveValue('Organizer')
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

  it('creates users and provides one edit operation in the selected fixed user group', async () => {
    const user = userEvent.setup()
    listUsers.mockResolvedValue({ data: { code: 0, data: [] } })
    createUser.mockResolvedValue({
      data: {
        code: 0, data: { id: 5, account: 'brand_new', name: '新品牌用户', phone: '13900000000', group_code: 'Brand' },
      },
    })
    deleteUser.mockResolvedValue({ data: { code: 0, data: { deleted: true } } })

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
    expect(screen.getByRole('button', { name: '修改 brand_new' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '删除' })).not.toBeInTheDocument()
    expect(deleteUser).not.toHaveBeenCalled()
  })

  it('updates user name password and group from the user list', async () => {
    const user = userEvent.setup()
    listUsers.mockResolvedValue({
      data: {
        code: 0, data: [
          { id: 6, account: 'brand_edit', name: '品牌用户', phone: '13700000000', group_code: 'Brand' },
        ],
      },
    })
    updateUser.mockResolvedValue({
      data: {
        code: 0, data: { id: 6, account: 'brand_edit', name: '文旅用户', phone: '13600000000', group_code: 'Government', artist_id: null },
      },
    })

    render(<UserManagement currentUser={{ account: 'root', group_code: 'root' }} />)

    expect(await screen.findByText('brand_edit')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '修改 brand_edit' }))
    await user.clear(screen.getByLabelText('用户名'))
    await user.type(screen.getByLabelText('用户名'), '文旅用户')
    await user.clear(within(screen.getByRole('dialog')).getByLabelText('手机号'))
    await user.type(within(screen.getByRole('dialog')).getByLabelText('手机号'), '13600000000')
    await user.type(screen.getByLabelText('新密码'), 'newpass123')
    await user.type(screen.getByLabelText('确认新密码'), 'newpass123')
    await user.selectOptions(within(screen.getByRole('dialog')).getByLabelText('用户组'), 'Government')
    await user.click(screen.getByRole('button', { name: '提交修改' }))

    await waitFor(() => {
      expect(updateUser).toHaveBeenCalledWith(6, {
        name: '文旅用户',
        phone: '13600000000',
        password: 'newpass123',
        group_code: 'Government',
        artist_id: null,
      })
    })
    expect(await screen.findByText('文旅用户')).toBeInTheDocument()
  })
})
