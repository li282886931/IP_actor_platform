"""Export audience layout from the canonical Pen file; replace design examples with bindings."""
import json, re
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
def compile_pages():
    pages = json.loads((ROOT/'deliverables/锐音场统一原型/锐音场-统一设计主稿.pen').read_text())['children']
    result = {}
    for platform,page in zip(('web','mobile'),pages):
        result[platform] = boards = {}
        for board in page['children']:
            code,_,title = board['name'].partition(' ')
            if not re.fullmatch(r'C\d+D?',code): continue
            def emit(nodes,group='',dx=0,dy=0):
                for n in nodes:
                    name=n.get('name',''); x=dx+n.get('x',0); y=dy+n.get('y',0); k=n['type']
                    if not group and (any(s in name for s in ('抽屉','助手')) or (x<204 or y<57) and platform=='web' or y<85 and platform=='mobile'): continue
                    if k not in ('frame','rectangle','text'): continue
                    v=n.get('content','')
                    if v.startswith(('/','本角色首页 /','来源与状态：')) or '静态设计稿' in v: continue
                    if '海湾现场' in v:v='$show'
                    elif '项目 V03' in v:v='来源：公开演出目录'
                    elif '样例' in v:v=('预约登记不代表购票；以官方渠道为准。' if '预约不等于购票' in v else '仅展示公开资料与本人记录')
                    if v=='2027':v='$year'
                    if '新功能待接入' in v:v='观众 · 公开资料与本人授权记录'
                    if '原型中' in v:v='本站不收集真实证件'
                    fill=n.get('fill','#ffffff')
                    if isinstance(fill,dict):fill=fill.get('colors',[{'color':'#ffffffbb'}])[0]['color']
                    row=dict(id=n['id'],k=k,x=x,y=y,g=group,v=v)
                    for key,source in [('w','width'),('h','height'),('size','fontSize'),('weight','fontWeight'),('r','cornerRadius')]:
                        if source in n:row[key]=n[source]
                    row['fill']=fill
                    if k=='frame':row['g']=name
                    if name in ('观众服务流程','八步项目导航'):row['k']='steps'
                    yield row
                    if k=='frame' and row['k']!='steps':yield from emit(n.get('children',[]),name,x,y)
            boards[code]=dict(id=board['id'],title=title,w=board['width'],h=board['height'],nodes=list(emit(board['children'])))
    return result
if __name__=='__main__':
    (ROOT/'ip_actor_uniapp_x/pen/audienceLayout.json').write_text(json.dumps(compile_pages(),ensure_ascii=False,separators=(',',':'))+'\n')
