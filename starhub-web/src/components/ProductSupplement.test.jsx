import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProductSupplement from './ProductSupplement'
import { getProductSupplement, supplementMutation } from '../decisionApi'

vi.mock('../decisionApi', () => ({ getProductSupplement: vi.fn(), supplementMutation: vi.fn() }))
const catalog = { checkpoints: [{ key: 'permit_venue', label: '许可与场地函', days: 120 }], artist_dimensions: ['fans'], risk_dimensions: [{ key: 'demand', label: '需求依据' }], tax_references: { simple: .8504 } }
const config = { id: 7, payload: { config: { name: '财务签字版', source: '财务复核', effective_date: '2026-12-01', signer: '财务', rollback_note: '使用历史版本', evidence_ids: [4], net_ticket_rate: .8504, tax_mode: 'simple', finance_confirmed: true, commission_rate: .05, exposure_limit: .3, closing_sales_floor: .6, local_occupancy_margin: .1, regional_application_days: 20, checkpoint_days: { permit_venue: 120 }, artist_weights: [], rule_actions: [] } } }
const source = { source: '真实财务材料', caliber: '逐档金额', statistical_date: '2026-12-15', version: '1', tier: 'first', status: 'pending', evidence_ids: [4] }
const data = extra => ({ visibility: 'internal', catalog, configs: [config], assessments: [], ...extra })
const response = value => ({ data: { data: value } })
function report(id = 8) {
  return { id, payload: { config_id: 7, inputs: { as_of: '2026-12-15', show_date: '2027-04-20', total_cost: 10000, gift_cost_in_budget: false, ticket_source: source, tickets: [{ name: '普通票', price: 100, seats: 100, gifts: 10, sales: { conservative: 20, base: 50, optimistic: 90 } }], risk_scores: [], artists: [], checkpoints: [], receipts: [], rights: [], clearances: [], cases: [] }, result: { status: 'pending_input', notice: '待人工审核', vetoes: ['S_V1'], plan_triggers: [], finance: { pure_breakeven: .5, gift_face_cost: 1000, formula: '逐档收入加总', scenarios: [{ key: 'base', sold: 50, weighted_price: 100, net: 4252, profit: -5748, sponsorship_gap: 5748, tiers: [{ name: '普通票', sold: 50, gross: 5000 }] }] }, risk: { value: null, groups: [] }, checkpoints: [{ key: 'permit_venue', label: '许可与场地函', date: '2026-12-21', status: 'pending', payment_frozen: false }], sponsorship: { received_cash: 0, commission: 0, excluded_amount: 0, rights: [] }, artists: [], sources: [source], cases: [], clearances: [], rule_hits: [], rule_actions: [], missing_fields: ['risk_scores.demand'] } } }
}
beforeEach(() => { getProductSupplement.mockResolvedValue(response(data())); supplementMutation.mockResolvedValue(response({ id: 8 })) })
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('has an honest empty state and no computed numbers before inputs', async () => {
  render(<ProductSupplement projectId={3} role="Organizer" />)
  expect(await screen.findByRole('heading', { name: '产品补充 · 票池与风控工作区' })).toBeInTheDocument()
  expect(screen.getAllByText('暂无记录').length).toBeGreaterThan(0)
  expect(screen.queryByText('50.00%')).not.toBeInTheDocument()
  expect(getProductSupplement).toHaveBeenCalledWith(3)
})
it('explains missing project permissions rather than displaying a generic loading failure',async()=>{
  getProductSupplement.mockRejectedValueOnce({response:{status:403}})
  render(<ProductSupplement projectId={3} role="Organizer" />)
  expect(await screen.findByRole('alert')).toHaveTextContent('当前账号没有查看产品补充的权限，请联系管理员。')
})

it('builds structured ticket input, keeps missing values absent, and saves a project-scoped snapshot', async () => {
  render(<ProductSupplement projectId={3} role="Organizer" />)
  await screen.findByLabelText('补充计算配置')
  const user = userEvent.setup()
  fireEvent.change(screen.getByLabelText('补充测算日期'), { target: { value: '2026-12-15' } })
  fireEvent.change(screen.getByLabelText('补充总成本（元）'), { target: { value: '10000' } })
  await user.selectOptions(screen.getByLabelText('预算已含赠票票面成本'), 'false')
  await user.click(screen.getByRole('button', { name: '添加票档' }))
  await user.type(screen.getByLabelText('票档1票档名称'), '普通票')
  for (const [label, value] of [['票档1票价（元）', '100'], ['票档1总座位数', '100'], ['票档1赠票张数', '10'], ['票档1保守销量', '20'], ['票档1基准销量', '50'], ['票档1乐观销量', '90']]) fireEvent.change(screen.getByLabelText(label), { target: { value } })
  await user.click(screen.getByRole('button', { name: '计算并保存补充报告' }))
  expect(supplementMutation).toHaveBeenCalledWith(3, 'assess', expect.objectContaining({ config_id: 7, inputs: expect.objectContaining({ as_of: '2026-12-15', total_cost: 10000, gift_cost_in_budget: false, ticket_source: null, tickets: [{ name: '普通票', price: 100, seats: 100, gifts: 10, sales: { conservative: 20, base: 50, optimistic: 90 } }] }) }), expect.any(String))
  expect(supplementMutation.mock.calls[0][2].inputs).not.toHaveProperty('local_occupancy_cap')
})

it('restores saved values and renders the immutable report and original source', async () => {
  getProductSupplement.mockResolvedValue(response(data({ assessments: [report()] })))
  render(<ProductSupplement projectId={3} role="Organizer" />)
  expect(await screen.findByLabelText('补充总成本（元）')).toHaveValue(10000)
  expect(screen.getByLabelText('票档1基准销量')).toHaveValue(50)
  expect(screen.getByText('未获批文已启动预售')).toBeInTheDocument()
  expect(screen.getByText('50.00%')).toBeInTheDocument()
  expect(screen.getByText(/来源：真实财务材料/)).toBeInTheDocument()
  expect(screen.getByLabelText('历史补充报告')).toHaveValue('8')
})

it('retries loading and keeps the same request key after a lost save response', async () => {
  getProductSupplement.mockRejectedValueOnce(new Error('offline'))
  render(<ProductSupplement projectId={3} role="Organizer" />)
  await userEvent.click(await screen.findByRole('button', { name: '重试' }))
  await screen.findByLabelText('补充测算日期')
  fireEvent.change(screen.getByLabelText('补充测算日期'), { target: { value: '2026-12-15' } })
  supplementMutation.mockRejectedValueOnce(new Error('连接中断'))
  await userEvent.click(screen.getByRole('button', { name: '计算并保存补充报告' }))
  expect(await screen.findByText('连接中断')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '计算并保存补充报告' }))
  expect(supplementMutation.mock.calls[0][3]).toBe(supplementMutation.mock.calls[1][3])
})

it('external roles see checkpoint progress without cost inputs or rankings', async () => {
  getProductSupplement.mockResolvedValue(response({ visibility: 'external', assessments: [{ id: 8, checkpoints: report().payload.result.checkpoints }] }))
  render(<ProductSupplement projectId={3} role="Government" />)
  expect(await screen.findByRole('heading', { name: '项目核验进度' })).toBeInTheDocument()
  expect(screen.getByText(/2026-12-21 · 许可与场地函/)).toBeInTheDocument()
  expect(screen.queryByLabelText('补充总成本（元）')).not.toBeInTheDocument()
  expect(screen.queryByText('艺人评分 · 10维原始分与身份门禁')).not.toBeInTheDocument()
})

it('dispatches the configured triggered rule to the real task API', async () => {
  const saved = report(); saved.payload.result.rule_hits = [{ key: 'R01', message: '销量不足' }]; saved.payload.result.rule_actions = [{ rule_key: 'R01', owner_id: 6, action: '复核票档' }]
  getProductSupplement.mockResolvedValue(response(data({ assessments: [saved] })))
  render(<ProductSupplement projectId={3} role="Organizer" />)
  await userEvent.click(await screen.findByRole('button', { name: '派给负责人 #6' }))
  expect(supplementMutation).toHaveBeenCalledWith(3, 'dispatch', { assessment_id: 8, rule_keys: ['R01'] }, expect.any(String))
})

it('saves a financially confirmed config with explicit signed metadata', async () => {
  render(<ProductSupplement projectId={3} role="Organizer" />)
  await screen.findByLabelText('补充版本名称')
  await userEvent.click(screen.getByText('配置财务口径、节点与权重'))
  await userEvent.click(screen.getByRole('button', { name: '保存配置版本' }))
  expect(supplementMutation).toHaveBeenCalledWith(3, 'config', expect.objectContaining({ parent_id: 7, config: expect.objectContaining({ evidence_ids: [4], finance_confirmed: true, tax_mode: 'simple', net_ticket_rate: .8504, commission_rate: .05 }) }), expect.any(String))
})

it('allows manual sign-off only after a reviewable report and sends proof ids', async () => {
  const saved = report(); saved.payload.result.status = 'ready_for_review'
  getProductSupplement.mockResolvedValue(response(data({ assessments: [saved] })))
  render(<ProductSupplement projectId={3} role="Organizer" />)
  await screen.findByLabelText('补充报告核验材料编号')
  await userEvent.type(screen.getByLabelText('补充报告核验材料编号'), '4')
  await userEvent.type(screen.getByLabelText('补充报告签署说明'), '人工复核通过')
  await userEvent.click(screen.getByRole('button', { name: '签署补充报告结论' }))
  expect(supplementMutation).toHaveBeenCalledWith(3, 'verify', { assessment_id: 8, evidence_ids: [4], note: '人工复核通过' }, expect.any(String))
})
