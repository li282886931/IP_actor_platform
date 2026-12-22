import io
import math
from copy import deepcopy

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH


REQUIRED_FINANCE_FIELDS = [
    "expected_attendance",
    "avg_ticket_price",
    "artist_fee",
    "venue_cost",
    "marketing_cost",
    "production_cost",
]


def build_feasibility_calculation(project, payload, version=None):
    if version and (version.input_snapshot or {}).get("show_calculation"):
        calculation = deepcopy(version.finance_result or {})
        if calculation.get("status") != "calculated":
            return {**calculation, "status": "pending_input"}
        inputs = version.input_snapshot["show_calculation"]
        calculation.update({
            "capacity": inputs["venue_capacity"],
            "avg_ticket_price": inputs["avg_ticket_price"],
            "tax_fee_rate": inputs["tax_fee_rate"],
            "ticketing_fee_rate": inputs["ticketing_fee_rate"],
            "sponsorship_income": inputs.get("sponsorship_income") or 0,
            "merchandise_income": inputs.get("merchandise_income") or 0,
            "source_version_id": version.id,
            "full_gross_ticket_revenue": inputs["venue_capacity"] * inputs["avg_ticket_price"],
            "full_net_ticket_revenue": round(inputs["venue_capacity"] * inputs["avg_ticket_price"]
                                           * (1 - inputs["tax_fee_rate"] - inputs["ticketing_fee_rate"])),
            "cost_inputs": inputs,
        })
        for key, scenario in calculation["scenarios"].items():
            scenario.update({
                "label": {"conservative": "保守", "neutral": "中性", "optimistic": "乐观"}[key],
                "occupancy_rate": scenario["occupancy_rate"] / 100,
                "total_income": scenario["total_revenue"],
                "net_profit": scenario["profit"],
            })
        return calculation

    values = {
        "expected_attendance": project.expected_attendance,
        "avg_ticket_price": project.avg_ticket_price,
        "artist_fee": project.artist_fee,
        "venue_cost": project.venue_cost,
        "marketing_cost": project.marketing_cost,
        "production_cost": project.production_cost,
    }
    missing = [field for field, value in values.items() if value is None]
    if payload.tax_fee_rate is None:
        missing.append("tax_fee_rate")
    if missing:
        return {
            "formula_version": "feasibility-v1",
            "status": "pending_input",
            "missing_fields": missing,
            "scenarios": {},
            "total_cost": None,
            "breakeven_occupancy_rate": None,
        }

    capacity = project.venue_capacity or values["expected_attendance"]
    ticket_price = values["avg_ticket_price"]
    tax_fee_rate = payload.tax_fee_rate
    sponsorship_income = payload.sponsorship_income or 0
    merchandise_income = payload.merchandise_income or 0
    total_cost = (
        values["artist_fee"]
        + values["venue_cost"]
        + values["marketing_cost"]
        + values["production_cost"]
    )
    full_net_ticket_revenue = capacity * ticket_price * (1 - tax_fee_rate)

    scenarios = {}
    for key, label, occupancy_rate in [
        ("conservative", "保守", 0.7),
        ("neutral", "中性", 0.8),
        ("optimistic", "乐观", 0.9),
    ]:
        attendance = round(capacity * occupancy_rate)
        gross_ticket_revenue = attendance * ticket_price
        net_ticket_revenue = round(gross_ticket_revenue * (1 - tax_fee_rate))
        total_income = net_ticket_revenue + sponsorship_income + merchandise_income
        net_profit = total_income - total_cost
        scenarios[key] = {
            "label": label,
            "occupancy_rate": occupancy_rate,
            "attendance": attendance,
            "avg_ticket_price": ticket_price,
            "gross_ticket_revenue": gross_ticket_revenue,
            "tax_fee_rate": tax_fee_rate,
            "net_ticket_revenue": net_ticket_revenue,
            "sponsorship_income": sponsorship_income,
            "merchandise_income": merchandise_income,
            "total_income": total_income,
            "total_cost": total_cost,
            "net_profit": net_profit,
            "roi": round(net_profit / total_cost, 4) if total_cost else None,
        }

    return {
        "formula_version": "feasibility-v1",
        "status": "calculated",
        "missing_fields": [],
        "capacity": capacity,
        "avg_ticket_price": ticket_price,
        "tax_fee_rate": tax_fee_rate,
        "sponsorship_income": sponsorship_income,
        "merchandise_income": merchandise_income,
        "total_cost": total_cost,
        "full_gross_ticket_revenue": capacity * ticket_price,
        "full_net_ticket_revenue": round(full_net_ticket_revenue),
        "breakeven_attendance": math.ceil(max(total_cost - sponsorship_income - merchandise_income, 0) / (ticket_price * (1 - tax_fee_rate))) if ticket_price else None,
        "breakeven_occupancy_rate": round(max(total_cost - sponsorship_income - merchandise_income, 0) / full_net_ticket_revenue, 4) if full_net_ticket_revenue else None,
        "scenarios": scenarios,
    }


def _money(value):
    return f"{int(value):,} 元" if value is not None else "待补齐"


def _percent(value):
    return f"{value * 100:.2f}%" if value is not None else "待补齐"


def add_connected_data(document, data):
    if not data:
        return
    document.add_heading('已接入数据使用情况', level=1)
    document.add_paragraph(f"参与研判：{data['source_count']} 个来源、{data['record_count']} 条记录；待核验 {data['pending_count']} 条。")
    document.add_paragraph(data['policy'])
    for source in data['sources']:
        document.add_heading(source['source_name'], level=2)
        document.add_paragraph(f"记录 {source['record_count']} 条，待核验 {source['pending_count']} 条；指标：" + '、'.join(source['metrics']))
        document.add_paragraph('全部记录的主题归类：' + '；'.join(f'{k} {v} 条' for k, v in source['topic_record_counts'].items()))
        for item in source['excerpts']:
            document.add_paragraph(item['content'])
            document.add_paragraph(f"来源：{item['source_uri']}；发布日期：{item['published_at'] or '待补齐'}；采集时间：{item['captured_at'] or '待补齐'}")
        if source['omitted_excerpt_count']:
            document.add_paragraph(f"另有 {source['omitted_excerpt_count']} 条记录已参与汇总，正文未逐条展开。")
    for source in data['excluded_sources']:
        document.add_paragraph(f"{source['source_name']}：{source['reason']}")
    document.add_paragraph('数据快照：' + data['fingerprint'])


def build_feasibility_report_docx(project, calculation, facts, risks, assumptions, *, copy_mode="template_enriched", connected_data=None):
    document = Document()
    document.add_heading(f"{project.name} 可行性研究报告", level=0)
    document.add_paragraph(f"艺人：{project.artist_name or '待确认'}")
    document.add_paragraph(f"城市/场馆：{project.city or '待确认'} / {project.venue or '待确认'}")
    document.add_paragraph(f"档期：{project.schedule or '待确认'}")
    document.add_paragraph("说明：本报告中的硬性财务数据由系统参数计算生成，外部资料和人工录入内容均需保留核验。")

    sections = [
        "第一章 项目概述",
        "第二章 市场分析",
        "第三章 场地与档期比较",
        "第四章 投资预算",
        "第五章 定价策略与产出预估",
        "第六章 盈亏平衡与投资回报",
        "第七章 风险评估与应对",
        "第八章 结论与建议",
        "附录 数据来源",
    ]
    document.add_heading("目录", level=1)
    for section in sections:
        document.add_paragraph(section)

    document.add_heading("第一章 项目概述", level=1)
    document.add_paragraph(
        f"本项目拟围绕{project.artist_name or '目标艺人'}在{project.city or '目标城市'}开展{project.type or '演出'}项目，"
        f"计划场馆为{project.venue or '待确认场馆'}，预计可售规模按 {calculation.get('capacity', '待补齐')} 人测算。"
    )

    document.add_heading("第二章 市场分析", level=1)
    if facts:
        for fact in facts[:8]:
            document.add_paragraph(f"{fact.title}：{fact.content or '内容待补充'}（来源：{fact.source or '未标注'}；状态：{fact.status}）")
    else:
        document.add_paragraph("暂无已录入事实资料，建议补齐艺人热度、竞品项目、票务平台与社媒声量证据。")

    document.add_heading("第三章 场地与档期比较", level=1)
    document.add_paragraph(
        f"当前测算场馆为{project.venue or '待确认'}，档期为{project.schedule or '待确认'}。场馆容量、报批周期、周边交通与同档期竞品需在推进前完成复核。"
    )

    document.add_heading("第四章 投资预算", level=1)
    table = document.add_table(rows=1, cols=2)
    table.rows[0].cells[0].text = "成本项"
    table.rows[0].cells[1].text = "金额"
    for label, value in [
        ("艺人成本", project.artist_fee),
        ("场馆成本", project.venue_cost),
        ("营销成本", project.marketing_cost),
        ("制作成本", project.production_cost),
        ("总成本", calculation.get("total_cost")),
    ]:
        row = table.add_row().cells
        row[0].text = label
        row[1].text = _money(value)
    for key, label in [
        ("security_cost", "安保费用"), ("travel_cost", "交通费用"),
        ("accommodation_cost", "住宿费用"), ("insurance_cost", "保险费用"),
        ("approval_cost", "审批费用"), ("contingency_cost", "预备费用"),
    ]:
        if key in calculation.get("cost_inputs", {}):
            row = table.add_row().cells
            row[0].text = label
            row[1].text = _money(calculation["cost_inputs"][key])

    document.add_heading("第五章 定价策略与产出预估", level=1)
    document.add_paragraph(
        f"平均票价按 {_money(project.avg_ticket_price).replace(' 元', ' 元/人')} 测算；税费率按 {_percent(calculation.get('tax_fee_rate'))} 扣减，"
        f"票务服务费率为 {_percent(calculation.get('ticketing_fee_rate'))}。"
    )
    scenario_table = document.add_table(rows=1, cols=7)
    headers = ["情景", "上座率", "人数", "毛票房", "净票房", "总收入", "净利润"]
    for index, header in enumerate(headers):
        scenario_table.rows[0].cells[index].text = header
    for scenario in calculation.get("scenarios", {}).values():
        row = scenario_table.add_row().cells
        row[0].text = scenario["label"]
        row[1].text = _percent(scenario["occupancy_rate"])
        row[2].text = f"{scenario['attendance']:,}"
        row[3].text = _money(scenario["gross_ticket_revenue"])
        row[4].text = _money(scenario["net_ticket_revenue"])
        row[5].text = _money(scenario["total_income"])
        row[6].text = _money(scenario["net_profit"])

    document.add_heading("第六章 盈亏平衡与投资回报", level=1)
    document.add_paragraph(
        f"盈亏平衡人数为 {calculation.get('breakeven_attendance') if calculation.get('breakeven_attendance') is not None else '待补齐'} 人，"
        f"盈亏平衡上座率为 {_percent(calculation.get('breakeven_occupancy_rate'))}。"
    )
    neutral = calculation.get("scenarios", {}).get("neutral") or {}
    document.add_paragraph(
        f"中性情境净利润为 {_money(neutral.get('net_profit'))}，项目成本回报率为 {_percent(neutral.get('roi'))}。"
    )
    document.add_paragraph("项目成本回报率 = 项目净利润 / 项目总成本，不代表出资方合同收益率；资金安全须另行核验合同、资金监管与付款节点。")

    document.add_heading("第七章 风险评估与应对", level=1)
    if risks:
        for risk in risks[:8]:
            document.add_paragraph(f"{risk.title}：等级 {risk.level}；应对：{risk.mitigation or '待补充'}。")
    else:
        document.add_paragraph("暂无风险记录，建议补齐审批、艺人授权、场地安全、票务销售和资金合同风险。")

    document.add_heading("第八章 结论与建议", level=1)
    if neutral.get("net_profit", 0) >= 0:
        document.add_paragraph("按当前参数，中性情境具备正向收益空间，建议在完成政策审批、场地安全与艺人授权核验后进入下一阶段。")
    else:
        document.add_paragraph("按当前参数，中性情境未覆盖总成本，建议重新审视成本结构、票价策略、赞助收入与上座率假设。")
    if assumptions:
        document.add_paragraph("关键假设：")
        for assumption in assumptions[:6]:
            document.add_paragraph(f"{assumption.title}：{assumption.content or '待补充'}（置信度 {assumption.confidence}%）")

    document.add_heading("附录 数据来源", level=1)
    document.add_paragraph(f"报告生成模式：{copy_mode}")
    rates = " / ".join(_percent(item["occupancy_rate"]) for item in calculation.get("scenarios", {}).values())
    document.add_paragraph(f"财务测算口径：满座毛票房、扣费净票房、{rates} 三档上座率、总收入、净利润、项目成本回报率与盈亏平衡上座率。")
    if calculation.get("source_version_id"):
        document.add_paragraph(f"财务数据沿用测算版本 ID {calculation['source_version_id']}，不使用后续版本参数。")
    document.add_paragraph("外部采集、文档解析和 AI 生成建议均作为待核验证据，不直接替代人工决策。")
    add_connected_data(document, connected_data)

    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def build_reference_decision_report_docx(project, facts, risks, references, *, connected_data=None):
    """Build a report from report-reference evidence without inventing finance data."""
    document = Document()
    title = document.add_heading(f"{project.name} 决策参考报告", level=0)
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    document.add_paragraph("数据状态：待核验")
    document.add_paragraph(
        "本报告根据项目内已标记为报告参考的证据生成，仅用于整理候选方案、"
        "核验口径、风险与行动条件；不构成艺人签约、实际票房、销量、成本、"
        "结算或投资收益结论，仅作待核验决策材料。"
    )

    sections = [
        "一、结论先行",
        "二、报告口径与方法",
        "三、参考材料与版本状态",
        "四、待核验事实",
        "五、风险与处置动作",
        "六、正式可研报告前置条件",
        "附录：引用材料",
    ]
    document.add_heading("目录", level=1)
    for section in sections:
        document.add_paragraph(section)

    document.add_heading("一、结论先行", level=1)
    document.add_paragraph(
        "当前参考材料仅支持形成待核验的决策摘要。存在不同方案或版本时，"
        "系统保留差异并提示负责人确认最终有效版本，不自动选择艺人或更新财务参数。"
    )

    document.add_heading("二、报告口径与方法", level=1)
    document.add_paragraph(
        "后续正式报告采用结论先行、候选方案横向比较、参数与公式可追溯、"
        "悲观/中性/乐观三情景、风险与处置、行动清单、来源与核验状态的结构。"
    )
    document.add_paragraph(
        "粉丝数、社媒热度、公开售罄描述和带票估算属于线索或意愿指标，"
        "不能替代项目级票务授权数据、书面报价、合同或结算凭证。"
    )

    document.add_heading("三、参考材料与版本状态", level=1)
    table = document.add_table(rows=1, cols=4)
    for index, header in enumerate(["材料", "用途", "页数", "状态"]):
        table.rows[0].cells[index].text = header
    for reference in references:
        metadata = reference.meta or {}
        row = table.add_row().cells
        row[0].text = reference.name
        row[1].text = metadata.get("reference_summary") or metadata.get("reference_role") or "报告参考"
        row[2].text = str(metadata.get("page_count") or "未标注")
        row[3].text = reference.status or "needs_review"

    document.add_heading("四、待核验事实", level=1)
    if facts:
        for fact in facts[:12]:
            document.add_paragraph(
                f"{fact.title}：{fact.content or '内容待补充'}"
                f"（来源：{fact.source or '未标注'}；状态：{fact.status}）"
            )
    else:
        document.add_paragraph("暂无待核验事实，需先补充项目、艺人、场馆、票务或市场材料。")

    document.add_heading("五、风险与处置动作", level=1)
    if risks:
        risk_table = document.add_table(rows=1, cols=3)
        for index, header in enumerate(["风险", "等级", "处置动作"]):
            risk_table.rows[0].cells[index].text = header
        for risk in risks[:12]:
            row = risk_table.add_row().cells
            row[0].text = risk.title
            row[1].text = risk.level
            row[2].text = risk.mitigation or "待补充"
    else:
        document.add_paragraph("暂无风险记录，需补齐版本、报价、档期、票务、合同和资金风险。")

    document.add_heading("六、正式可研报告前置条件", level=1)
    for item in [
        "取得艺人经纪或授权代表的书面报价、可用档期、拼盘权益与违约条款。",
        "确认场馆可售座位、租赁报价、报批周期和同档期竞品。",
        "取得项目级票务只读数据授权，核验销量、退款、核销与结算。",
        "取得冠名、文旅和企业包场的合同金额、到账条件与付款节点。",
    ]:
        document.add_paragraph(item, style="List Bullet")

    document.add_heading("附录：引用材料", level=1)
    for reference in references:
        metadata = reference.meta or {}
        document.add_paragraph(
            f"证据 #{reference.id}｜{reference.name}｜"
            f"SHA-256：{metadata.get('sha256') or '未记录'}｜"
            f"核验状态：{reference.status or 'needs_review'}"
        )
    document.add_paragraph("报告生成原则：引用材料用于组织与说明；真实财务测算仅使用经核验的项目参数。")
    add_connected_data(document, connected_data)

    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()
