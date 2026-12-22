"""Editable reports share an immutable, authenticated analysis snapshot."""
import hashlib
import io
import json
import re
from pathlib import Path
from docx import Document
from openpyxl import load_workbook
from openpyxl.cell.cell import MergedCell

TEMPLATES = Path(__file__).parent / 'templates'
TITLES = {'R01': '市场背调与数据统计', 'R02': '艺人评估与项目分析报告',
          'R03': '项目可行性研究报告', 'R04': '团队及领导汇报文件', 'R05': '优化与执行方案'}
RULE_VERSION = 'report-suite-v2-original-geometry'
LABELS = {'name':'项目名称','type':'项目类型','city':'城市','venue':'场馆','schedule':'档期',
          'artist_name':'艺人','venue_capacity':'场馆容量（人）','expected_attendance':'预计人数（人）',
          'avg_ticket_price':'平均票价（元）','artist_fee':'艺人费用（元）','venue_cost':'场馆费用（元）',
          'marketing_cost':'宣发费用（元）','production_cost':'制作费用（元）','available_funds':'已落实资金（元）',
          'ticket_tiers':'票档','title':'事项','content':'内容','source':'来源','status':'状态','id':'记录编号',
          'source_url':'来源链接','published_at':'发布日期','captured_at':'采集时间','artist':'艺人',
          'show':'场次','level':'风险等级','mitigation':'缓释措施','description':'说明','assignee_id':'负责人编号',
          'due_date':'截止日期','result':'交付结果','required_evidence':'前置证明','missing_fields':'缺失字段',
          'profit':'利润（元）','breakeven_rate':'综合保本率','redline':'红线检查','source_id':'来源编号',
          'total_cost':'总成本（元）','total_revenue':'收入（元）','net_ticket_revenue':'净票房（元）',
          'gross_ticket_revenue':'票房（元）','breakeven_attendance':'保本人数（人）'}


def clean(value):
    text = str(value)
    text = re.sub(r'<think\b[^>]*>.*?</think>', '', text, flags=re.S | re.I)
    return re.sub(r'<[^>]*(?:think|reasoning_content)[^>]*>', '', text, flags=re.I)


def shown(value):
    if value is None or value == '':
        return '待补齐'
    if isinstance(value, dict):
        return '\n'.join(f'{LABELS.get(k,k)}：{shown(v)}' for k,v in value.items()
                         if not re.search('think|reasoning_content|token|secret|password|credential|authorization', k, re.I)) or '暂无记录'
    if isinstance(value, list):
        return '\n'.join(shown(v) for v in value) or '暂无记录'
    return clean(value)


def template_hash():
    digest = hashlib.sha256()
    for key in TITLES:
        digest.update((TEMPLATES / (key + ('.xlsx' if key == 'R01' else '.docx'))).read_bytes())
    return digest.hexdigest()


def finance_view(snapshot):
    p, f = snapshot['project'], snapshot['finance']
    required = ['expected_attendance', 'avg_ticket_price', 'artist_fee', 'venue_cost', 'marketing_cost', 'production_cost']
    missing = [key for key in required if p.get(key) is None]
    if missing or f.get('status') != 'calculated':
        return {'status': '数据待补齐', 'missing_fields': missing or f.get('missing_fields') or ['财务测算'],
                'profit': None, 'breakeven_rate': None, 'redline': 'V2待核验；V3须独立止损预案及审批'}
    neutral = (f.get('scenarios') or {}).get('neutral') or {}
    # A persisted calculation is an auditable result, never inferred from AI prose.
    capacity, attendance = p.get('venue_capacity'), f.get('breakeven_attendance')
    rate = attendance / capacity if capacity and attendance is not None else None
    return {'status': '已测算，需负责人核验', 'missing_fields': [], 'profit': neutral.get('profit', f.get('profit')),
            'breakeven_rate': rate,
            'redline': 'V2受阻：综合保本率大于50%' if rate is not None and rate > .5 else 'V2待规则复核；V3须独立止损预案及审批'}


def sections(snapshot):
    p = snapshot['project']
    finance = finance_view(snapshot)
    common = shown(p)
    result = snapshot['analysis']
    financial = shown(finance) + '\n盈利/赔本概率：待评估（尚无已验证模型）'
    if not finance['missing_fields']:
        financial += '\n' + shown({k:v for k,v in snapshot['finance'].items() if k in {
            'total_cost','total_revenue','gross_ticket_revenue','net_ticket_revenue','breakeven_attendance'}})
    rows = lambda name: '\n'.join(shown(row) for row in snapshot.get(name, [])) or '暂无记录'
    sources = rows('evidences') + '\n授权接入资料：' + shown(snapshot.get('connected_data'))
    conclusion = '候选分析：' + shown(result.get('model_analysis') or result.get('analysis_summary')) + '\n' + financial
    pending = '待补齐：' + shown(result.get('missing_materials')) + '\n' + rows('gates')
    return {
        'R02': [conclusion, p.get('artist_name') or '待补齐', '评分规则、样本与排名待核验', financial,
                '报价与延期合作须书面确认', pending, '候选规则待确认', '淘汰结论待负责人核验', rows('risks')+'\n'+sources],
        'R03': [conclusion, common, financial, '仅使用绑定版本测算；销量实绩待票务授权',
                '未设置对比方案，交叉点待补齐', rows('facts')+'\n假设：'+rows('assumptions'), sources, rows('tasks'), pending+'\n'+rows('risks')],
        'R04': [conclusion, financial, '已落实资金：'+shown(p.get('available_funds')), pending,
                rows('tasks'), shown(result.get('human_review_questions')), rows('tasks'), sources],
        'R05': [pending+'\n'+rows('risks'), '备选方案需补齐报价、档期与场馆条件后核验', rows('tasks'),
                rows('tasks'), '销量、退款、核销、结算须项目级只读授权；暂无授权实绩',
                financial+'\n止损预案及审批：待负责人补齐', rows('tasks')],
    }


def replace_marker(paragraph, marker, value):
    """Replace a marker across runs without destroying paragraph/run geometry."""
    cursor = 0
    while marker in paragraph.text[cursor:]:
        runs = paragraph.runs
        start = paragraph.text.index(marker, cursor)
        end = start + len(marker)
        offset = 0
        first = True
        for run in runs:
            text = run.text
            right = offset + len(text)
            if offset < end and right > start:
                left_cut = max(0, start - offset)
                right_cut = min(len(text), end - offset)
                run.text = text[:left_cut] + (value if first else '') + text[right_cut:]
                first = False
            offset = right
        if first:
            raise ValueError('Template marker is not contained in editable runs')
        cursor = start + len(value)


def build_report(key, snapshot):
    output = io.BytesIO()
    if key == 'R01':
        book = load_workbook(TEMPLATES / 'R01.xlsx')
        groups = [list(snapshot['project'].items()), [('艺人', snapshot['project'].get('artist_name'))], [],
                  [('场馆', snapshot['project'].get('venue'))], [('票档', snapshot['project'].get('ticket_tiers'))],
                  [], [], [], [(str(i+1), r) for i, r in enumerate(snapshot['evidences'])],
                  list(finance_view(snapshot).items()), [(str(i+1), r) for i,r in enumerate(snapshot['risks'])],
                  [(str(i+1), r) for i,r in enumerate(snapshot['tasks'])], [('授权资料', snapshot.get('connected_data'))]]
        for sheet, rows in zip(book, groups):
            if sheet.title == '财务口径':
                rows += [(field, snapshot['project'].get(field)) for field in ['artist_fee','venue_cost','marketing_cost','production_cost']]
            # Keep geometry/merged regions but choose writable cells; no historical values survive.
            for index, (label, value) in enumerate([('项目', snapshot['project'].get('name')), ('字段/资料','当前版本结果'), *rows] or []):
                row = index + 1
                cells = [sheet.cell(row, col) for col in range(1, max(sheet.max_column, 3)+1)
                         if not isinstance(sheet.cell(row,col), MergedCell)]
                cell_value = value if isinstance(value, (int,float)) and not isinstance(value,bool) else shown(value)
                values = [LABELS.get(label,label), cell_value] if len(cells)>1 else [f'{LABELS.get(label,label)}：{shown(value)}']
                for cell, text in zip(cells, values):
                    cell.value = text
                    if isinstance(text,str):cell.data_type = 's'  # spreadsheet formula injection protection
            sheet.print_area = f'A1:{sheet.cell(len(rows)+2, sheet.max_column).coordinate}'
            cost_fields = ['artist_fee','venue_cost','marketing_cost','production_cost']
            if sheet.title == '财务口径' and all(isinstance(snapshot['project'].get(k),(int,float)) for k in cost_fields):
                # Original merged rows may have just one editable cell; use a fresh
                # calculation block so every formula input remains individually editable.
                first=sheet.max_row+1
                for offset,key in enumerate(cost_fields):
                    sheet.cell(first+offset,1,LABELS[key])
                    sheet.cell(first+offset,2,snapshot['project'][key])
                row=first+4
                sheet.cell(row,1,'四项成本合计（元）')
                sheet.cell(row,2,f'=SUM(B{first}:B{first+3})')
                sheet.print_area=f'A1:{sheet.cell(row,sheet.max_column).coordinate}'
        book.save(output)
    else:
        doc = Document(TEMPLATES / f'{key}.docx')
        notice = ('数据草稿；需负责人核验。第五份按原稿执行章节派生。' if key == 'R05' else
                  '数据草稿；需负责人核验。保留原稿页面、表格与样式；当前版本数据较长时自动续页。')
        replacements = {'{{title}}': TITLES[key], '{{project}}': shown(snapshot['project'].get('name')), '{{notice}}': notice}
        replacements.update({f'{{{{section{i}}}}}': shown(v) for i,v in enumerate(sections(snapshot)[key])})
        paragraphs = [*doc.paragraphs, *(p for table in doc.tables for row in table.rows for cell in row.cells for p in cell.paragraphs)]
        for p in paragraphs:
            for marker, value in replacements.items():
                if marker in p.text:
                    replace_marker(p, marker, value)
        doc.save(output)
    return output.getvalue()


def build_pdf_preview(key, snapshot):
    """Explicit text preview, not a claim of Word-to-PDF layout equivalence."""
    import fitz
    doc = fitz.open()
    text = TITLES[key] + '\n文本预览（以可编辑Word为准）\n' + '\n\n'.join(shown(v) for v in sections(snapshot)[key])
    lines = [line[i:i+42] for line in text.splitlines() for i in range(0, max(len(line),1),42)]
    limit = 26 if key == 'R03' else 40
    for offset in range(0,len(lines),limit):
        page = doc.new_page(width=842 if key=='R03' else 595, height=595 if key=='R03' else 842)
        page.insert_text((40,50), '\n'.join(lines[offset:offset+limit]), fontname='china-s', fontsize=11)
    data=doc.tobytes(); doc.close(); return data
