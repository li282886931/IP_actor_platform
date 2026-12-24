"""Extract investor panel labels and geometry from the desktop design master."""
import json
from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
source = root / 'deliverables/锐音场统一原型/锐音场-统一设计主稿.pen'
target = root / 'starhub-web/src/pen/investorBoards.json'
page = next(p for p in json.loads(source.read_text())['children'] if 'Web' in p['name'])
boards = {}
for node in page['children']:
    code = node['name'].split()[0]
    if not re.fullmatch(r'I\d+(?:a|D)?', code):
        continue
    frames = {f['name']: {'bounds': [f[k] for k in ('x', 'y', 'width', 'height')],
                           'labels': [n['content'] for n in f.get('children', []) if n['type'] == 'text']}
              for f in node['children'] if f['type'] == 'frame'}
    boards[code] = {'id': node['id'], 'title': node['name'].split(' ', 1)[1],
                    'size': [node['width'], node['height']], 'frames': frames}
target.write_text(json.dumps(boards, ensure_ascii=False, indent=2) + '\n')
