from pathlib import Path
import json, subprocess, re, unittest

HERE=Path(__file__).parent
OUT=Path('/Users/bytedance/IP_actor_platform/deliverables/锐音场全面核对原型')
KEYS=['A16','A26','A33','A41','A42','A43','A48','A51','B04','C12','M02','U02','F01','C02','B05','C08','F02']
results={}
for mode,label,count in [('web','Web后台',92),('mobile','小程序',95)]:
    rows=[]
    for start in range(0,count,8):
        code='''function txt(n,on=true){on=on&&n.enabled!==false;let s=on&&n.type==='text'?n.content+' ':'';for(const c of n.children||[])s+=txt(c,on);return s}const a=[];Get((n,c)=>{if(c.depth===1){a.push(n);c.skipChildren()}});for(const n of a.slice(START,END)){const q=Get(n.id,{depth:14});Print('VERIFY '+JSON.stringify({id:q.id,name:q.name,context:q.context,text:txt(q),placeholder:q.placeholder}));}'''.replace('START',str(start)).replace('END',str(start+8))
        r=subprocess.run(['pen','interactive','--in',str(OUT/f'锐音场-{label}-全面核对.pen')],input='execute('+json.dumps({'description':'分批回读核验输入、待办与保留规则','input':code})+')\nexit()\n',text=True,capture_output=True,check=True)
        (HERE/f'{mode}-verify-{start}.log').write_text(r.stdout+'\n'+r.stderr)
        rows += [json.loads(x[7:]) for x in r.stdout.splitlines() if x.startswith('VERIFY ')]
    assert len(rows)==count
    assert all(not row.get('placeholder') for row in rows)
    names=[row['name'] for row in rows]
    assert len(set(names))==count
    tasks=[row for row in rows if re.match(r'^AD(?:1\d|2[0-6]) ',row['name'])]
    assert len(tasks)==17
    for i,key in enumerate(KEYS):
        task=next(row for row in tasks if row['name'].startswith(f'AD{10+i} '))
        assert key in task['text']
        assert all(s in task['text'] for s in ['建议负责人','前置条件','执行与交付','验收标准'])
        assert '**验收：**' in task['context']
    create=' '.join(row['text'] for row in rows if row['name'].startswith('B02'))
    for k in ['城市','场馆','票档','阵容','预算','档期','版权状态','已具备','手填','已落实资金']:
        assert k in create,(label,k)
    # 场馆、预算、票务和审批均可回到资料核验；概率不随清单同步而变成已验证。
    for prefix in ['B27 ','B28 ','B29 ','AD06 ','B11 ','B12 ']:assert any(n.startswith(prefix) for n in names)
    body=' '.join(row['text'] for row in rows)
    for k in ['V2','V3','待评估','不适用','不重复','凭证','审批','退票']:
        assert k in body,(label,k)
    for row in rows:
        if re.match(r'^B(?:27|28|29) ',row['name']):
            assert '主办方' in row['text']
            assert not any(s in row['text'] for s in ['AI 宣发','日历与风险监测','个人关注'])
    results[label]={'count':count,'tasks':17,'create_fields':10,'all_checks_passed':True}
    (HERE/f'{mode}-visible.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
    print(label,count,'screens; 17 task mappings; seven inputs and conditions verified')

class DesignChecks(unittest.TestCase):
    def test_both_formats_have_all_tasks(self):
        self.assertEqual([r['tasks'] for r in results.values()],[17,17])
    def test_preview_counts_match_canvas(self):
        for label,v in results.items():self.assertEqual(len(list((OUT/f'{label}-单屏').glob('*.png'))),v['count'])
    def test_task_priorities_match_original(self):
        original=(OUT/'接入与确认待办清单.md').read_text()
        pairs=re.findall(r'(?m)^### .*?｜([A-Z]\d{2})｜(P\d)',original)
        self.assertEqual(len(pairs),17)
        for mode in ['web','mobile']:
            rows=json.loads((HERE/f'{mode}-visible.json').read_text())
            for i,(code,p) in enumerate(pairs):
                task=next(x for x in rows if x['name'].startswith(f'AD{10+i} '))
                self.assertIn(code,task['text']);self.assertIn(p,task['text'])

(OUT/'落地条件与待办核验记录.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
if __name__=='__main__':unittest.main()
