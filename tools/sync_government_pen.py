"""Extract government board geometry from the maintained Pen source."""
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = root / 'deliverables/锐音场统一原型/锐音场-统一设计主稿.pen'
boards = {}
for key, page in zip(('web', 'mobile'), json.loads(source.read_text())['children']):
    boards[key] = {}
    for b in page['children']:
        code, _, title = b['name'].partition(' ')
        if not re.fullmatch(r'G\d+D?', code):
            continue
        frames = [dict(id=f['id'], name='八步项目导航' if f['name']=='政府文旅流程' else f['name'], x=f['x'], y=f['y'], w=f['width'], h=f['height'])
                  for f in b['children'] if f['type']=='frame' and '助手' not in f['name']]
        boards[key][code] = dict(id=b['id'], title=title, frames=sorted(frames,key=lambda f:(f['y'],f['x'])))
(root/'ip_actor_uniapp_x/pen/governmentLayout.json').write_text(json.dumps(boards,ensure_ascii=False,indent=2)+'\n')
