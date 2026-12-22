"""Keep original workbook geometry/styles; remove ALL historical content."""
from pathlib import Path
from openpyxl import load_workbook
from openpyxl.cell.cell import MergedCell

source = Path('deliverables/锐音场-自动报告模板规范/原始模板')
workbook = load_workbook(next(source.glob('*.xlsx')))
names = ['项目概览','候选艺人','艺人报价','场馆资料','票档方案','阵容组合','同期竞品','历史案例','市场资料','财务口径','风险清单','执行动作','来源与核验']
for sheet, name in zip(workbook, names):
    sheet.title = name
    for row in sheet:
        for cell in row:
            if not isinstance(cell, MergedCell):
                cell.value = None
                cell.hyperlink = None
                cell.comment = None
    sheet.sheet_state = 'visible'
    sheet.print_area = None
    sheet.print_title_rows = '1:2'
workbook.defined_names.clear()
workbook._external_links = []
workbook.save('app/documents/templates/R01.xlsx')
