// Development-only: runtime needs neither Node nor the docx package.
const fs = require('fs');
const {Document, Packer, Paragraph, HeadingLevel, Table, TableRow, TableCell, WidthType} = require('docx');
const out = 'app/documents/templates';
fs.mkdirSync(out, {recursive:true});
const sections = {
  R02: ['结论速览','主咖对比','评分排名','成本与组合','延期合作口径','备选结论','候选规则','淘汰清单','风险待办与数据来源'],
  R03: ['结论与方案对照','场馆选择','票价敏感性','绝对销量与上座率比较','交叉点','阵容与目标人群','历史案例','执行计划','待核实资料与风控附录'],
  R04: ['一页纸决策卡','方案排序与利润对比','现金敞口','前提与退路','倒排日历','需拍板事项','下一步动作','支撑资料附录'],
  R05: ['优化目标与阻塞原因','破局与备选方案','执行倒排','职责与交付物','票务与现场执行','止损预案与审批','下一步动作']
};
(async () => {for (const [key, headings] of Object.entries(sections)) {
  if (key !== 'R05') continue; // R02–R04 use sanitized original Word geometry.
  const children = [new Paragraph({text:'{{title}}',heading:HeadingLevel.TITLE}),new Paragraph('{{project}}'),new Paragraph('{{notice}}')];
  headings.forEach((text, i) => children.push(new Paragraph({text,heading:HeadingLevel.HEADING_1}),
    new Table({width:{size:100,type:WidthType.PERCENTAGE},rows:[new TableRow({children:[new TableCell({children:[new Paragraph('{{section'+i+'}}')]})]})]})));
  const doc = new Document({styles:{default:{document:{run:{font:'Microsoft YaHei',size:22},paragraph:{spacing:{after:120}}}}},
    sections:[{properties:{page:{size:{orientation:key==='R03'?'landscape':'portrait'},margin:{top:1134,bottom:1134,left:1134,right:1134}}},children}]});
  fs.writeFileSync(`${out}/${key}.docx`, await Packer.toBuffer(doc));
}
require('child_process').execFileSync(process.env.PYTHON || 'python3', ['tools/build_original_report_templates.py'], {stdio:'inherit'});
})();
