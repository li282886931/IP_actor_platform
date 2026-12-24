import json
import re
from tools.sync_root_pen_navigation import MENU, nav_item, section, source


def test_root_primary_navigation_targets_and_section_selection():
    for page in json.loads(source.read_bytes())['children']:
        mobile='小程序' in page['name']
        for b in page['children']:
            code=b['name'].split()[0]
            if not re.fullmatch(r'(AD|H)\d+[a-zA-Z]*',code): continue
            children=b['children']
            if mobile:
                nav=next(n for n in children if n['name'] in ('账号与数据管理','root 一级导航'))
                labels=[n for n in nav['children'] if n.get('type')=='text' and re.match(r'^[123] ',n['content'])]
                assert [n['content'][2:] for n in labels]==[s for s,_ in MENU]
                targets=[n for n in nav['children'] if n['type']=='rectangle']
                assert [n['metadata']['target'] for n in targets]==[s for _,s in MENU]
                assert [n['content'][2:] for n in labels if n['fill']=='#0066CC']==[dict((k,v) for v,k in MENU)[section(code)]]
            else:
                labels=[n for n in children if nav_item(n) and n['type']=='text']
                assert [(n['content'],n['metadata']['target']) for n in labels]==MENU
                assert [n['metadata']['target'] for n in labels if n['fill']=='#1D1D1F']==[section(code)]
                assert sum(n['name']=='深蓝玻璃导航' for n in children)==1
