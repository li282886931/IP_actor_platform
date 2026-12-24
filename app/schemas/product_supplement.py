"""Project-scoped contracts for the product supplement, independent of older reports."""
from datetime import date
from typing import Annotated, Literal
from pydantic import Field, model_validator
from app.schemas.collaboration import RequestIn, StrictModel
from app.schemas.decision_platform import Amount, Rate, Key

Text = Annotated[str, Field(min_length=1, max_length=1000)]
GROUPS = {'market': '市场', 'product': '产品', 'finance': '财务', 'execution': '执行'}
RISK_DIMENSIONS = {
    'demand': ('market', '需求依据'), 'competition': ('market', '同期竞品'), 'city': ('market', '城市匹配'),
    'program': ('product', '节目方案'), 'audience': ('product', '观众匹配'), 'pricing': ('product', '票价验证'),
    'breakeven': ('finance', '回本能力'), 'cashflow': ('finance', '资金保障'), 'exposure': ('finance', '不可逆敞口'),
    'permits': ('execution', '审批许可'), 'copyright': ('execution', '节目清权'), 'safety': ('execution', '安全履约'),
}
ARTIST_DIMENSIONS = ['fans', 'city_heat', 'project_fit', 'historical_boxoffice', 'schedule',
                     'cost', 'expected_tickets', 'price_support', 'cross_region', 'cost_efficiency']
CHECKPOINTS = {'permit_venue': (120, '许可与场地函'), 'program_rights': (90, '节目清权'),
               'culture_acceptance': (60, '文旅受理'), 'public_safety': (45, '公安安全'),
               'ticket_freeze': (30, '票版冻结'), 'closing': (10, '尾盘决策')}


class Source(StrictModel):
    source: Text
    caliber: Text
    statistical_date: date
    version: Text
    tier: Literal['first', 'second', 'third']
    status: Literal['pending', 'verified'] = 'pending'
    evidence_ids: list[int] = Field(default_factory=list, max_length=100)
    source_url: str = Field(default='', max_length=2000, pattern=r'^(https?://\S+)?$')


class ArtistWeight(StrictModel):
    key: Literal['fans', 'city_heat', 'project_fit', 'historical_boxoffice', 'schedule',
                 'cost', 'expected_tickets', 'price_support', 'cross_region', 'cost_efficiency']
    selection: Rate
    finance: Rate


class RuleAction(StrictModel):
    rule_key: Key
    category: Literal['通用', '个唱', '拼盘', '音乐节', '剧院', '文旅演艺', '电竞']
    action: Text
    owner_id: int = Field(gt=0)
    due_date: date | None = None


class SupplementConfig(StrictModel):
    name: Text
    source: Text
    project_category: Literal['个唱', '拼盘', '音乐节', '剧院', '文旅演艺', '电竞'] | None = None
    effective_date: date
    signer: Text
    rollback_note: Text
    evidence_ids: list[int] = Field(min_length=1, max_length=100)
    net_ticket_rate: Annotated[float, Field(gt=0, le=1, allow_inf_nan=False)]
    tax_mode: Literal['simple', 'general', 'custom']
    finance_confirmed: Literal[True]
    commission_rate: Rate
    exposure_limit: Rate = .3
    closing_sales_floor: Rate = .6
    local_occupancy_margin: Rate = .1
    regional_application_days: int = Field(default=20, ge=0, le=730)
    checkpoint_days: dict[str, int] = Field(default_factory=lambda: {k: v[0] for k, v in CHECKPOINTS.items()})
    artist_weights: list[ArtistWeight] = Field(default_factory=list, max_length=10)
    rule_version_id: int | None = Field(default=None, gt=0)
    rule_actions: list[RuleAction] = Field(default_factory=list, max_length=32)

    @model_validator(mode='after')
    def coherent(self):
        expected = {'simple': .8504, 'general': .8218}.get(self.tax_mode)
        if expected is not None and abs(self.net_ticket_rate - expected) > 1e-9:
            raise ValueError('税务模式与净票房系数不一致；其他口径请选择自定义')
        if set(self.checkpoint_days) != set(CHECKPOINTS) or any(v < 0 or v > 730 for v in self.checkpoint_days.values()):
            raise ValueError('须配置完整六节点，提前天数在0–730内')
        days = list(self.checkpoint_days[k] for k in CHECKPOINTS)
        if days != sorted(days, reverse=True):
            raise ValueError('六节点日期须按推进顺序倒排')
        if self.artist_weights:
            if {w.key for w in self.artist_weights} != set(ARTIST_DIMENSIONS) or len(self.artist_weights) != 10:
                raise ValueError('艺人双权重须为互不重复的完整10维')
            if any(abs(sum(getattr(w, field) for w in self.artist_weights) - 1) > 1e-9 for field in ('selection', 'finance')):
                raise ValueError('两套艺人权重须分别合计为1')
        if len({r.rule_key for r in self.rule_actions}) != len(self.rule_actions):
            raise ValueError('规则负责人配置不得重复')
        if self.rule_actions and not self.rule_version_id:
            raise ValueError('规则派单须关联真实规则版本')
        return self


class ConfigIn(RequestIn):
    parent_id: int | None = Field(default=None, gt=0)
    config: SupplementConfig


class TicketTier(StrictModel):
    name: Text
    price: Amount
    seats: int = Field(ge=0)
    gifts: int = Field(default=0, ge=0)
    sales: dict[Literal['conservative', 'base', 'optimistic'], int] = Field(default_factory=dict)

    @model_validator(mode='after')
    def capacity(self):
        if self.gifts > self.seats or any(v < 0 or v > self.seats - self.gifts for v in self.sales.values()):
            raise ValueError('赠票及各情景销量不得超过对应票档座位')
        return self


class TicketScenarioIn(RequestIn):
    total_cost: Amount
    net_ticket_rate: Annotated[float, Field(gt=0, le=1, allow_inf_nan=False)]
    gift_cost_in_budget: bool
    tickets: list[TicketTier] = Field(min_length=1, max_length=30)

    @model_validator(mode='after')
    def validate_scenarios(self):
        if len({tier.name for tier in self.tickets}) != len(self.tickets):
            raise ValueError('票档名称不得重复')
        for tier in self.tickets:
            quantities = [tier.sales.get(key) for key in ('conservative', 'base', 'optimistic')]
            if None in quantities or quantities != sorted(quantities):
                raise ValueError('每个票档须填写三个情景，销量须按压力、基准、乐观递增或持平')
        if not any(tier.price > 0 and tier.seats > tier.gifts for tier in self.tickets):
            raise ValueError('至少需要一个有票价和可售座位的票档')
        return self


class RiskScore(StrictModel):
    key: Key
    score: Annotated[float, Field(ge=0, le=10, allow_inf_nan=False)]
    source: Source


class ArtistMetric(StrictModel):
    key: Key
    score: Annotated[float, Field(ge=0, le=10, allow_inf_nan=False)]
    source: Source
    platform: str = ''
    window: str = ''
    sample_size: int | None = Field(default=None, gt=0)

    @model_validator(mode='after')
    def measurement(self):
        if self.key not in ARTIST_DIMENSIONS:
            raise ValueError('未知艺人指标')
        if self.key in {'fans', 'city_heat', 'expected_tickets'} and not (self.platform and self.window and self.sample_size):
            raise ValueError('交互指标须提供平台、统计时窗和样本数')
        return self


class ArtistAssessment(StrictModel):
    artist_id: int = Field(gt=0)
    identity_compliant: bool | None = None
    source: Source
    metrics: list[ArtistMetric] = Field(default_factory=list, max_length=10)

    @model_validator(mode='after')
    def unique(self):
        if len({m.key for m in self.metrics}) != len(self.metrics):
            raise ValueError('艺人指标不得重复')
        return self


class Checkpoint(StrictModel):
    key: Key
    completed: bool = False
    source: Source
    note: str = Field(default='', max_length=1000)


class Receipt(StrictModel):
    reference: Text
    kind: Literal['cash', 'barter', 'subsidy']
    amount: Amount
    source: Source


class Right(StrictModel):
    name: Text
    level: Literal['S', 'A', 'B']
    quantity: int = Field(gt=0)
    delivery_date: date
    carrier: Text
    acceptance: Text
    source: Source


class Clearance(StrictModel):
    work: Text
    gate: Literal['G1', 'G2', 'G3']
    source: Source


class Case(StrictModel):
    title: Text
    city: Text
    show_date: date
    category: Text
    scale: int | None = Field(default=None, ge=0)
    lineup: str = ''
    price_range: str = ''
    public_response: str = ''
    core_ticket_sellers: str = ''
    inefficient_artists: str = ''
    weighted_price: Amount | None = None
    ticket_gross: Amount | None = None
    occupancy: Rate | None = None
    failure_reason: str = ''
    source: Source


class Assessment(StrictModel):
    as_of: date
    show_date: date | None = None
    total_cost: Amount | None = None
    gift_cost_in_budget: bool | None = None
    tickets: list[TicketTier] = Field(default_factory=list, max_length=30)
    ticket_source: Source | None = None
    cost_source: Source | None = None
    nonrefundable_spend: Amount | None = None
    presale_ratio: Rate | None = None
    permit_received: bool | None = None
    presale_started: bool | None = None
    headliner: bool | None = None
    venue_level_verified: bool | None = None
    local_occupancy_cap: Rate | None = None
    joint_organizer: bool | None = None
    regional_artist: bool | None = None
    regional_application_lead_days: int | None = Field(default=None, ge=0, le=730)
    gate_source: Source | None = None
    risk_scores: list[RiskScore] = Field(default_factory=list, max_length=12)
    artists: list[ArtistAssessment] = Field(default_factory=list, max_length=100)
    checkpoints: list[Checkpoint] = Field(default_factory=list, max_length=6)
    receipts: list[Receipt] = Field(default_factory=list, max_length=100)
    rights: list[Right] = Field(default_factory=list, max_length=100)
    clearances: list[Clearance] = Field(default_factory=list, max_length=300)
    cases: list[Case] = Field(default_factory=list, max_length=100)
    sources: list[Source] = Field(default_factory=list, max_length=100)
    rule_report_id: int | None = Field(default=None, gt=0)

    @model_validator(mode='after')
    def unique(self):
        for rows, field in ((self.tickets, 'name'), (self.risk_scores, 'key'), (self.artists, 'artist_id'),
                            (self.checkpoints, 'key'), (self.receipts, 'reference'), (self.rights, 'name'),
                            ):
            if len({getattr(r, field) for r in rows}) != len(rows):
                raise ValueError('同类记录不得重复')
        if len({(c.work, c.gate) for c in self.clearances}) != len(self.clearances):
            raise ValueError('作品清权门禁不得重复')
        if len({(c.title, c.city, c.show_date) for c in self.cases}) != len(self.cases):
            raise ValueError('同名同城同日案例不得重复')
        if any(s.key not in RISK_DIMENSIONS for s in self.risk_scores):
            raise ValueError('未知风险评分维度')
        if any(c.key not in CHECKPOINTS for c in self.checkpoints):
            raise ValueError('未知推进节点')
        if self.total_cost is not None and self.nonrefundable_spend is not None and self.nonrefundable_spend > self.total_cost:
            raise ValueError('不可逆敞口不得大于总成本')
        return self


class AssessIn(RequestIn):
    config_id: int = Field(gt=0)
    inputs: Assessment


class DispatchIn(RequestIn):
    assessment_id: int = Field(gt=0)
    rule_keys: list[Key] = Field(min_length=1, max_length=32)

    @model_validator(mode='after')
    def unique(self):
        if len(set(self.rule_keys)) != len(self.rule_keys):
            raise ValueError('派单规则不得重复')
        return self


class VerifyIn(RequestIn):
    assessment_id: int = Field(gt=0)
    evidence_ids: list[int] = Field(min_length=1, max_length=100)
    note: Text
