"""Compile frame geometry and navigation from the brand design, excluding business examples."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
def compile_boards():
    result = {}
    for platform, page in zip(('web', 'mobile'), json.loads((ROOT / 'deliverables/锐音场统一原型/锐音场-统一设计主稿.pen').read_text())['children']):
        boards = result[platform] = {}
        for board in page['children']:
            code, _, title = board['name'].partition(' ')
            if not re.fullmatch(r'BR\d+D?', code):
                continue
            frames = [{'name': '八步项目导航' if n['name']=='品牌合作流程' else n['name'], 'id': n['id'], 'x': n['x'], 'y': n['y'], 'w': n['width'], 'h': n['height']}
                      for n in board['children'] if n['type'] == 'frame' and not any(k in n['name'] for k in ('助手','抽屉'))]
            boards[code] = dict(id=board['id'], title=title, w=board['width'], h=board['height'], frames=frames)
    return result
if __name__ == '__main__':
    (ROOT / 'ip_actor_uniapp_x/pen/brandLayout.json').write_text(json.dumps(compile_boards(), ensure_ascii=False, indent=2)+'\n')
