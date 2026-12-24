"""Compile artist work areas from the unique Pen master (no example business data)."""
import json,re
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'deliverables/锐音场统一原型/锐音场-统一设计主稿.pen'
DEST=ROOT/'ip_actor_uniapp_x/pen/artistLayout.json'
def compile_pages():
    result={}
    for platform,page in zip(('web','mobile'),json.loads(SOURCE.read_text())['children']):
        layouts=result[platform]={}
        for f in page['children']:
            code=f.get('name','').split(' ')[0]
            if not re.fullmatch(r'A\d+D?',code):continue
            mobile=platform=='mobile'
            def walk(nodes,parent='',dx=0,dy=0):
                for n in nodes:
                    typ=n['type'];name=n.get('name','');x=n.get('x',0)+dx;y=n.get('y',0)+dy
                    if not parent and (('助手' in name or '抽屉' in name) or
                        (not mobile and (x<204 or y<57)) or
                        (mobile and (y<85 or name=='磨砂操作栏' and y<200)) or typ=='ellipse'):continue
                    if not parent and name in ('艺人工作流程','八步项目导航'):
                        yield dict(id=n['id'],kind='steps',x=x,y=y,w=n['width'],h=n['height']);continue
                    if typ not in ('text','rectangle','frame'):continue
                    if typ=='text' and ('静态设计稿' in n['content'] or n['content'].startswith('/') or '本角色首页 /' in n['content']):continue
                    value=n.get('content','');ref=value
                    if typ=='text' and (re.search('样例|艺人甲|海湾现场|项目 V03|已按约定整理物料',value) or value in ['已绑定','执行中','未申请','提交成功','任务结果已提交','记录已发送给下一处理人，状态待处理。','主办方待验收；退回后可补件重提。','1'] and parent!='三步操作指引' and parent!='首次使用三步'):
                        ref='$'+n['id'];value=''
                    fill=n.get('fill')
                    if isinstance(fill,dict):fill=fill.get('colors',[{'color':'#ffffffcc'}])[0]['color']
                    item=dict(id=n['id'],kind=typ,x=x,y=y,group=parent,ref=ref)
                    for k,v in [('w',n.get('width')),('h',n.get('height')),('bg' if typ!='text' else 'color',fill),('radius',n.get('cornerRadius')),('size',n.get('fontSize')),('weight',n.get('fontWeight')),('value',value)]:
                        if v is not None and v!='':item[k]=v
                    if typ=='frame':item['group']=name
                    yield item
                    if typ=='frame':yield from walk(n.get('children',[]),name,x,y)
            layouts[code]=dict(id=f['id'],w=f['width'],h=f['height'],nodes=list(walk(f['children'])))
    return result
if __name__=='__main__':DEST.write_text(json.dumps(compile_pages(),ensure_ascii=False,separators=(',',':'))+'\n')
