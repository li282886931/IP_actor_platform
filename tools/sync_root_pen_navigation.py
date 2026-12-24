"""Normalize the root workspace in the canonical design, without editing business boards."""
import copy
import json
import os
import re
import tempfile
from pathlib import Path

from tools.sync_role_flow_design import source, walk

MENU = [('创建角色账号','AD01'), ('项目授权','AD03'), ('数据接入','AD02')]

def section(code):
    return 'AD01' if code in ('AD01','AD04') else 'AD03' if code=='AD03' else 'AD02'

def nav_item(n):
    return n.get('type') in ('rectangle','text') and n.get('x',999)<195 and 100<=n.get('y',0)<=215

def clone(node, prefix):
    node=copy.deepcopy(node)
    for child in walk(node): child['id']=prefix+'-'+child['id']
    return node

def action(n,label,code):
    n['metadata']={'type':'prototype-action','action':label,'target':code}

def update(doc):
    for page in doc['children']:
        mobile='小程序' in page['name']
        boards={b['name'].split()[0]:b for b in page['children'] if re.match(r'^(AD|H)\d',b['name'])}
        templates={k:[copy.deepcopy(n) for n in boards[k]['children'] if nav_item(n)] for _,k in MENU} if not mobile else {}
        for code,b in boards.items():
            ns=b['children']; dest=section(code)
            if not mobile:
                if code=='AD01' and sum(n['name']=='深蓝玻璃导航' for n in ns)>1:
                    # Only remove the obscured first rail; keep the top bar and forms.
                    start=next(i for i,n in enumerate(ns) if n['name']=='深蓝玻璃导航')
                    end=next(i for i,n in enumerate(ns[start:],start) if n['name']=='磨砂操作栏')
                    del ns[start:end]
                first=next(i for i,n in enumerate(ns) if nav_item(n))
                ns[:]=[n for n in ns if not nav_item(n)]
                items=[]
                for n in templates[dest]:
                    raw=n['id'].split('--rootmenu--')[-1]
                    key=raw if code==dest else b['id']+'--rootmenu--'+raw
                    item=copy.deepcopy(n);item['id']=key
                    row=min(2,(n['y']-103)//45)
                    action(item,*MENU[row])
                    items.append(item)
                ns[first:first]=items
                crumb=next(n for n in ns if n['type']=='text' and n.get('x') in (230,232) and n.get('y') in (18,19))
                label=dict((k,v) for v,k in MENU)[dest]
                crumb['content']=crumb['name']='root 管理员   /   '+label
            elif code.startswith('H') and not any(n['name']=='root 一级导航' for n in ns):
                # Top row is workspace-wide, bottom row is local to the tool page.
                detail=next(n for n in ns if n['name']=='数据调用与权限')
                top=clone(next(n for n in boards['AD02']['children'] if n['name']=='账号与数据管理'),b['id']+'-root')
                top.update(name='root 一级导航',height=52)
                top['children']=top['children'][:-1]
                detail.update(y=262,height=62)
                detail['children'][-1]['y']=43
                ns.insert(ns.index(detail),top)
            for n in walk(b):
                if n.get('name')=='步骤 1 角色账号':
                    n['name']='步骤 1 创建角色账号';action(n,*MENU[0])
                if n.get('type')!='text': continue
                old=n['content']
                changes={
                    '项目授权入口为拟新增；管理员不自动拥有经营权限。':'项目授权按账号与项目分别配置；管理员不自动拥有经营权限。',
                    '拟新增入口；只授予当前项目需要的职责。':'只授予当前项目需要的职责。',
                    '下一步：AD01 创建角色账号 / AD02 数据接入':'选择管理事项：创建角色账号 / 项目授权 / 数据接入',
                    '✓  角色账号':'✓  创建角色账号','□  数据接入':'□  项目授权','□  项目授权':'□  数据接入',
                    '先分配账号，再核对来源与职责；资料核验按待办推进。':'按需管理账号、项目授权或数据接入；三项可独立进入。',
                }
                changes.update({'1 角色账号':'1 创建角色账号','当前：角色账号 · 维护账号':'当前：创建角色账号 · 维护账号'})
                new=changes.get(old,old) if n.get('name')!='root 指引选项' else old
                if new!=old:
                    n['content']=new
                    n['name']='root 指引选项' if new.startswith('□') else new
            if code=='AD04' and mobile:
                f=next(n for n in ns if n['name']=='从当前任务开始')
                for i,((label,target),desc) in enumerate(zip(MENU,['按用户组创建和维护账号','为指定账号配置当前项目的职责','核对数据来源、凭据与接入状态'])):
                    for n in f['children']:
                        if n.get('y')==62+i*69 and n['type']=='text':n['name']=n['content']=label
                        if n.get('y')==87+i*69 and n['type']=='text':n['name']=n['content']=desc
                        if n.get('y')==68+i*69 and n.get('content')=='进入':action(n,label,target)

if __name__=='__main__':
    before=source.read_bytes();doc=json.loads(before);update(doc)
    with tempfile.NamedTemporaryFile(dir=source.parent,delete=False) as f:
        f.write((json.dumps(doc,ensure_ascii=False,indent=2)+'\n').encode())
    try:
        assert source.read_bytes()==before, '主稿已变化，请重新核对'
        os.chmod(f.name,source.stat().st_mode);os.replace(f.name,source)
    finally: Path(f.name).unlink(missing_ok=True)
