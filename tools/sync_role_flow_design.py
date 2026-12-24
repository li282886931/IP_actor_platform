"""Apply role workflow labels to the existing Pen components, retaining board IDs."""
import json
import os
import tempfile
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = root / 'deliverables/锐音场统一原型/锐音场-统一设计主稿.pen'
config = json.loads((root/'ip_actor_uniapp_x/pen/roleFlows.json').read_text())
roles = {'BR':'Brand','G':'Government','I':'Investor','A':'Artist','C':'Audience'}
names={'BR':'品牌合作流程','G':'政府文旅流程','I':'投资评估流程','A':'艺人工作流程','C':'观众服务流程',
       'AD':'账号与数据管理','H':'数据调用与权限','X':'账号访问指引'}
admin=[('创建角色账号','维护账号','AD01'),('项目授权','配置职责','AD03'),('数据接入','核对来源','AD02')]
harness=[('调用范围','核对数据来源','H01'),('工具权限','查看调用状态','H02')]

def walk(node):
    yield node
    for child in node.get('children',[]): yield from walk(child)

def model(prefix,code,mobile):
    if prefix=='AD':
        return admin, {'AD04':1,'AD01':1,'AD03':2}.get(code,3)
    if prefix=='H': return harness,2 if code=='H02' else 1
    if prefix=='X':
        if code=='X00': return [('阅读协议','确认服务条款',None),('登录账号','验证当前身份',None),('进入工作区','按账号角色进入',None)],2
        return [('确认身份','核对账号与空间',None),('核对授权','联系项目管理员',None),('恢复访问','授权后重新进入',None)],2
    role=roles[prefix]
    rows=config['flows'][role]
    active=config['aliases'][role].get(code,next((i+1 for i,r in enumerate(rows) if r[2]==code),1))
    return [(r[0],r[1],r[3] if mobile and len(r)>3 else r[2]) for r in rows],active

def update(document):
    for page in document['children']:
        mobile = '小程序' in page['name']
        for board in page['children']:
            name = board.get('name','')
            match = re.match(r'([A-Z]+)\d+[a-zA-Z]*',name)
            if not match: continue
            code = match[0]
            children = board.get('children',[])
            if not mobile and any(n.get('name')=='深蓝玻璃导航' for n in children) and not any(n.get('name')=='收起侧栏' for n in children):
                children.append(dict(type='text',id='rail-'+board['id'],name='收起侧栏',content='‹',x=164,y=57,width=24,height=28,fontFamily='Noto Sans SC',fontWeight='600',fontSize=20,fill='#50627C',textAlign='center'))
            prefix=match[1]
            if prefix not in names: continue
            rows,active=model(prefix,code,mobile)
            for frame in walk(board):
                if frame.get('type')=='text':
                    frame['content']=re.sub(r'当前(?:速算|评分|报批|开票|自检|复盘|立项|执行)(?=\s*/)', '当前：'+rows[active-1][0], frame.get('content',''))
                if frame.get('name') not in ('八步项目导航',names[prefix]): continue
                frame['name']=names[prefix]
                old=frame['children']
                cells=[old[i:i+3] for i in range(0,len(old)-1,3)]
                assert len(cells)>=len(rows) and all([n['type'] for n in c]==['rectangle','text','text'] for c in cells)
                columns=min(3,len(rows)) if mobile else len(rows)
                width=(frame['width']-16-5*(columns-1))/columns
                for i,(row,cell) in enumerate(zip(rows,cells)):
                    x=8+(i%columns)*(width+5); y=6+i//columns*43
                    box,title,hint=cell
                    box.update(x=x,y=y,width=width,name=f'步骤 {i+1} {row[0]}',fill='#E4EFFFCC' if active==i+1 else '#F6F8FCB8')
                    for k in ('stroke','strokeWidth','strokeAlignment'):box.pop(k,None)
                    if active==i+1:box.update(stroke='#BBD7FA',strokeWidth=1,strokeAlignment='inner')
                    if row[2]:box['metadata']=dict(type='prototype-action',action=row[0],target=row[2])
                    for n,content,dy in [(title,f'{i+1} {row[0]}',3),(hint,row[1],21)]:
                        n.update(x=x+6,y=y+dy,width=width-9,name=content,content=content)
                    title['fill']='#0066CC' if active==i+1 else '#62626B'
                old[-1]['content']='当前：'+' · '.join(rows[active-1][:2])
                if mobile and prefix=='H' and frame['height']==62:old[-1]['y']=43
                frame['children']=[n for c in cells[:len(rows)] for n in c]+[old[-1]]

if __name__=='__main__':
    original=source.read_text()
    document=json.loads(original)
    update(document)
    with tempfile.NamedTemporaryFile(dir=source.parent,delete=False) as tmp:
        tmp.write((json.dumps(document,ensure_ascii=False,indent=2)+'\n').encode())
    try:
        assert source.read_text()==original, '设计主稿已更改，请重新运行'
        os.chmod(tmp.name,source.stat().st_mode)
        os.replace(tmp.name,source)
    finally:Path(tmp.name).unlink(missing_ok=True)
