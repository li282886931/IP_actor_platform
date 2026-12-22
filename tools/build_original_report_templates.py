"""Build sanitized editable templates while retaining original Word geometry."""
from pathlib import Path
from docx import Document
from docx.oxml.ns import qn
from docx.enum.table import WD_ROW_HEIGHT_RULE

ROOT = Path(__file__).resolve().parents[1]
SOURCES = {
    'R02': ROOT/'output/word-layout/converted/12_拾光影歌云南站候选艺人综合评估报告.docx',
    'R03': ROOT/'output/word-layout/converted/拾光影歌昆明站_可行性研究报告_v4.docx',
    'R04': ROOT/'deliverables/锐音场-自动报告模板规范/原始模板/拾光影歌昆明站_二选一决策_定稿v6.docx',
}
HEADINGS = {
    'R02': ['结论速览','主咖对比','评分排名','成本与组合','延期合作口径','备选结论','候选规则','淘汰清单','风险待办与数据来源'],
    'R03': ['结论与方案对照','场馆选择','票价敏感性','绝对销量与上座率比较','交叉点','阵容与目标人群','历史案例','执行计划','待核实资料与风控附录'],
    'R04': ['一页纸决策卡','方案排序与利润对比','现金敞口','前提与退路','倒排日历','需拍板事项','下一步动作','支撑资料附录'],
}
SAFE_HEADERS = {'事项','结论','项','艺人','方案','合计','判定','身份','差额处理','现金报价','得分',
                '成本','均价','净票房','保本张数','保本上座','满座利润','判断','日期','星期','变量',
                '阵容','艺人费','落地','赠票','总盘','ROI','基准','推导','上座','保本上座率',
                '场馆/日期','基准利润','需卖出','占可售','科目','证据','来源','负责人','备注',
                '状态','风险','建议','动作','时间','任务','金额','内容','数据','#'}


def put(paragraph, text):
    """Keep paragraph properties and the original first run's typography."""
    runs = paragraph.runs
    (runs[0] if runs else paragraph.add_run()).text = text


def sanitize(doc):
    # Clear every text-bearing XML part, including hidden runs, metadata, headers,
    # footers and styles. Reject embedded historical files rather than retaining them.
    for part in doc.part.package.parts:
        if part.partname.startswith(('/word/media/', '/word/embeddings/')):
            raise ValueError('Original contains unreviewed embedded content')
        root = getattr(part, '_element', None)
        if root is not None:
            for node in root.iter():
                if len(node) == 0 and node.text:
                    node.text = None
                if node.tag == qn('w:instrText'):
                    node.text = None
            # No old hyperlink destinations or comments may survive.
        for rel in list(part.rels.values()):
            if rel.is_external or (not rel.is_external and str(rel.target_part.partname).startswith('/customXml/')):
                part.drop_rel(rel.rId)
    props = doc.core_properties
    props.title = '锐音场当前版本报告模板'
    props.author = '锐音场'
    props.last_modified_by = '锐音场'


def build_template(key, source, destination):
    doc = Document(source)
    headers = [[c.text for c in t.rows[0].cells] if t.rows else [] for t in doc.tables]
    sanitize(doc)
    paragraphs = [p for p in doc.paragraphs if not p._p.xpath('.//w:sectPr')]
    if len(paragraphs) < 3 + len(HEADINGS[key])*2:
        raise ValueError('Original lacks sufficient editable body paragraphs')
    for p, marker in zip(paragraphs[:3], ['{{title}}','{{project}}','{{notice}}']):
        put(p, marker)
    # Distribute the current-version sections across the original document flow.
    # Body paragraphs have the full page width, so variable data is never squeezed
    # into an original narrow cell or a fixed-position text box.
    available = paragraphs[3:]
    for index, heading in enumerate(HEADINGS[key]):
        position = index*(len(available)-1)//len(HEADINGS[key])
        put(available[position], heading)
        p = available[position+1]
        put(p, '{{section'+str(index)+'}}')
        p.paragraph_format.keep_with_next = False
        p.paragraph_format.keep_together = False
        p.paragraph_format.line_spacing = 1.15
    # Keep the original grids and borders. Empty structural tables carry an
    # explicit neutral state, rather than historical quotes or conclusions.
    for table, labels in zip(doc.tables, headers):
        for row in table.rows:
            if row.height_rule == WD_ROW_HEIGHT_RULE.EXACTLY:
                row.height_rule = WD_ROW_HEIGHT_RULE.AT_LEAST
        seen = set()
        if table.rows:
            for cell, label in zip(table.rows[0].cells, labels):
                if cell._tc in seen:
                    continue
                seen.add(cell._tc)
                put(cell.paragraphs[0], label if label in SAFE_HEADERS else '')
            row = table.rows[1] if len(table.rows)>1 else table.rows[0]
            put(row.cells[0].paragraphs[0], '暂无记录')
    destination.parent.mkdir(parents=True, exist_ok=True)
    doc.save(destination)


def main():
    for key, source in SOURCES.items():
        build_template(key, source, ROOT/'app/documents/templates'/f'{key}.docx')


if __name__ == '__main__':
    main()
