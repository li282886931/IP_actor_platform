from pathlib import Path
import json, subprocess, re, zipfile
from pypdf import PdfReader

HERE=Path(__file__).parent
OUT=Path('/Users/bytedance/IP_actor_platform/deliverables/锐音场全面核对原型')
target=OUT/'锐音场-Web后台-全面核对.pen'
code='''const selected=[];Get((n,c)=>{if(c.depth===1){if(/^AD(?:07|08|1[0-9]|2[0-6]) /.test(n.name))selected.push(n);c.skipChildren()}});for(const n of selected){Update(n.id,{placeholder:true});for(const q of Get(n.id,{depth:1}).children){if(q.x===12&&(q.y===103||q.y===110))Update(q.id,{y:q.y+45});if(q.type==='text'&&q.content==='创建角色账号')Update(q.id,{fill:'#BDD0EA',fontWeight:'400'});if(q.type==='text'&&q.content==='数据接入')Update(q.id,{fill:'#FFFFFF',fontWeight:'700'});if(q.x===230&&q.y===18&&q.type==='text')Update(q.id,{content:'管理员   /   数据接入',name:'管理员   /   数据接入'});if(q.x===23&&q.y===114)Update(q.id,{fill:'#8CA6C4'});if(q.x===23&&q.y===161)Update(q.id,{fill:'#9ABFFF'});}Update(n.id,{placeholder:false});Print('NAV '+n.name);}'''
r=subprocess.run(['pen','interactive','--in',str(target),'--out',str(target)],input='execute('+json.dumps({'description':'将接入待办归入管理员数据接入菜单','input':code})+')\nsave()\nexit()\n',text=True,capture_output=True,check=True)
(HERE/'web-nav.log').write_text(r.stdout)
assert 'Error' not in r.stdout
idx=json.loads((HERE/'web-index.json').read_text());rows=[s for s in idx if re.match(r'^AD(?:07|08|1[0-9]|2[0-6]) ',s[1])]
assert len(rows)==19
dest=OUT/'Web后台-单屏'
code='for(const [id,name] of '+json.dumps(rows,ensure_ascii=False)+'){Export([id],"png",'+json.dumps(str(dest))+',{scale:1})}'
subprocess.run(['pen','interactive','--in',str(target)],input='execute('+json.dumps({'description':'导出菜单归属修正后的待办页','input':code})+')\nexit()\n',capture_output=True,text=True,check=True)
for id,name in rows:(dest/(id+'.png')).replace(dest/(name+'.png'))
req=json.loads((OUT/'核对明细.json').read_text())
assert len(req)==92
for mode,label in [('web','Web后台'),('mobile','小程序')]:
    names=[name for _,name in json.loads((HERE/f'{mode}-index.json').read_text())]
    k='web_frames' if mode=='web' else 'mobile_frames'
    for row in req:
        for code in re.findall(r'\b(?:B|BR|I|G|A|C|AD|X)[0-9]{2}\b',row[k]):
            assert any(n.startswith(code+' ') for n in names),(label,row['id'],code)
old=json.loads((OUT/'核验记录.json').read_text())
for label,mode in [('Web后台','web'),('小程序','mobile')]:
    old['screens'][label]['count']=len(json.loads((HERE/f'{mode}-index.json').read_text()))
    old['screens'][label]['names']=[s[1] for s in json.loads((HERE/f'{mode}-index.json').read_text())]
old['latest_update']='2026-12-21 七项落地输入与17项待办同步；原92条引用保留。'
(OUT/'核验记录.json').write_text(json.dumps(old,ensure_ascii=False,indent=2))
print('19 admin pages assigned to data menu; original 92 requirement mappings preserved')
