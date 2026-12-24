import copy
import re
import json
from tools.sync_role_flow_design import model, names, source, update, walk


def test_saved_pen_uses_correct_role_workflows_on_both_platforms():
    document = json.loads(source.read_text())
    for page in document['children']:
        mobile = '小程序' in page['name']
        codes = {b['name'].split()[0] for b in page['children']}
        assert {f'A12{s}' for s in ('','a','b','c','d')} <= codes
        seen = set()
        for board in page['children']:
            code = board['name'].split()[0]
            prefix = re.match('[A-Z]+',code)
            if not prefix or prefix[0] not in names: continue
            assert not any(n.get('name')=='八步项目导航' or n.get('content')=='1 立项' for n in walk(board))
            if re.fullmatch(r'A1[1-6][a-d]?',code): continue  # newcomer subflow
            group=prefix[0]
            frame, = [n for n in walk(board) if n.get('name')==names[group]]
            rows, active = model(group,code,mobile)
            seen.add(group)
            cells=frame['children']
            assert len(cells)==3*len(rows)+1
            for i,(label,hint,target) in enumerate(rows):
                box,title,caption=cells[3*i:3*i+3]
                assert title['content']==f'{i+1} {label}' and caption['content']==hint
                assert (title['fill']=='#0066CC')==(i+1==active)
                if target: assert box['metadata']['target']==target and target in codes
            assert cells[-1]['content']=='当前：'+' · '.join(rows[active-1][:2])
        assert seen==set(names)
    again=copy.deepcopy(document)
    update(again)
    assert again==document
