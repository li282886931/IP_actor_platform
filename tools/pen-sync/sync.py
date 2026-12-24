from pathlib import Path
import json, subprocess, sys, re, ast

ROOT = Path('/Users/bytedance/IP_actor_platform')
OUT = ROOT / 'deliverables/锐音场全面核对原型'
HERE = Path(__file__).parent
OLD = Path('/tmp/rypen.0QeZjC')
mode = sys.argv[1]
label = 'Web后台' if mode == 'web' else '小程序'
nav = json.loads(subprocess.check_output(['node', '--no-warnings', '--input-type=module', '-e', "import {navigationByRole,roleMeta} from './starhub-web/src/roleConfig.js'; console.log(JSON.stringify(Object.fromEntries(Object.entries(navigationByRole).map(([r,items])=>[r,{label:roleMeta[r].label,items}]))))"], cwd=ROOT, text=True))
allow = ast.literal_eval(re.search(r'allow=(\{.*?\})\n', (OLD/'menu-only.py').read_text()).group(1))
keys = {'Organizer':'B','Investor':'I','Brand':'BR','Government':'G','Artist':'A','Audience':'C','Admin':'AD'}
for role, obj in nav.items():
    obj['items'] = [x for x in obj['items'] if x['label'] in allow[keys[role]]]
text = (OUT/'接入与确认待办清单.md').read_text()
sections = re.split(r'(?m)^### ', text)[1:]
tasks = []
shorts = ['报告导出与分享','资金监管与放款','粉丝活动与直播','用途授权与撤回','官方购票与候补','订单同步与退改','动态风险监测','规则校准与回测','计算与报告性能','十项实证资料','数据飞轮与高定','盈利赔本概率','信用与担保主张','净票房率口径','增量价值与收费','招商佣金与定价','AI合同与融资边界']
for i, section in enumerate(sections):
    head, body = section.split('\n', 1)
    body = body.split('\n## ')[0].strip()
    code, priority = re.findall(r'｜([A-Z]\d{2})｜(P\d)', head)[0]
    taskid = f'T{i+1:02d}' if i < 13 else f'Q{i-12}'
    tasks.append({'id':taskid,'code':code,'priority':priority,'title':shorts[i], 'original':head+'\n'+body})
assert len(tasks) == 17
src = (OLD/'shared.js').read_text().replace("clip:true,...(modal", "clip:true,...(modal")
src += '\n'+(OLD/'role-render.js').read_text().replace('MENU_DATA', json.dumps(nav,ensure_ascii=False)).replace('ROLE_DATA','[]')
src += '\nconst MODE='+json.dumps(mode)+';const TASKS='+json.dumps(tasks,ensure_ascii=False)+';\n'
src += (HERE/'screens.js').read_text()
target = OUT/f'锐音场-{label}-全面核对.pen'
cmd = 'execute('+json.dumps({'description':'同步待办清单并补齐演唱会落地条件','input':src},ensure_ascii=False)+')\nsave()\nexit()\n'
log = HERE/f'{mode}-sync.log'
with log.open('w') as f:
    subprocess.run(['pen','interactive','--in',str(target),'--out',str(target)],input=cmd,text=True,stdout=f,stderr=subprocess.STDOUT,check=True)
result = log.read_text()
assert 'Error' not in result, result[-5000:]
screens = [[x.strip() for x in line[6:].split(' ',1)] for line in result.splitlines() if line.startswith('FINAL ')]
assert len(screens) == (92 if mode=='web' else 95), result[-4000:]
(HERE/f'{mode}-index.json').write_text(json.dumps(screens,ensure_ascii=False))
exports = [s for s in screens if s[1].startswith(('B02','B11 ','B12 ','B27 ','B28 ','B29 ','AD06 ','AD07','AD08')) or (s[1].startswith('AD') and int(s[1][2:4])>=10)]
dest = OUT/f'{label}-单屏'
exportcode = 'for(const [id,name] of '+json.dumps(exports,ensure_ascii=False)+'){Export([id],"png",'+json.dumps(str(dest))+',{scale:1})}'
with (HERE/f'{mode}-export.log').open('w') as f:
    subprocess.run(['pen','interactive','--in',str(target)], input='execute('+json.dumps({'description':'导出更新的创建流程与待办画面','input':exportcode},ensure_ascii=False)+')\nexit()\n',text=True,stdout=f,stderr=subprocess.STDOUT,check=True)
for id, name in exports:
    p = dest/(id+'.png')
    assert p.exists(), name
    for prior in dest.glob(name.split(' ')[0]+' *.png'):
        if prior.stem != name: prior.unlink()
    p.replace(dest/(name+'.png'))
print(label, len(screens), 'screens;',len(exports),'updated exports')
