"""Generate route metadata from the unique pen source; never copy sample data."""
import hashlib
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT/'deliverables/锐音场统一原型/锐音场-统一设计主稿.pen'


def texts(node):
    if node.get('type') == 'text':
        yield node
    for child in node.get('children', []):
        yield from texts(child)


def build_manifest():
    document = json.loads(SOURCE.read_text())
    result = {'source': str(SOURCE.relative_to(ROOT)), 'sha256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
              'tokens': {'ink':'#1D1D1F','muted':'#62626B','primary':'#0066CC',
                         'background':['#EAF1FC','#F0EDF7','#E9F3F3'], 'sidebarWidth':204, 'radius':18},
              'web':[], 'mobile':[]}
    for page, kind in zip(document['children'], ['web','mobile']):
        for frame in page['children']:
            match = re.match(r'^([A-Z]+\d+[a-zA-Z0-9]*)\s+(.+)', frame.get('name',''))
            if frame.get('type') != 'frame' or not match:
                continue
            code, title = match.groups()
            role = re.match('[A-Z]+', code)[0]
            panels=[]
            for child in frame.get('children',[]):
                if child.get('type')!='frame' or child.get('width',0)<200 or child.get('height',0)<65:
                    continue
                candidates=list(texts(child))
                if not candidates:
                    continue
                heading=candidates[0].get('content','').split('\n')[0]
                # Headings only: no prototype quotations, metrics, results or rows.
                if len(heading)>36 or re.search(r'\d|原型|示例|样例',heading):
                    heading=child.get('name','资料与记录')
                panels.append({'title':heading, 'width':child.get('width'), 'height':child.get('height')})
            base=re.match(r'[A-Z]+\d+',code)[0]
            suffix=code[len(base):]
            slug=base.lower()+('-'+suffix.lower() if suffix and suffix[0].isupper() else suffix)
            result[kind].append({'id':frame['id'],'code':code,'path':slug,'title':title,'role':role,
                                'width':frame['width'],'height':frame['height'],'panels':panels})
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--preserve-pages', action='store_true',
                        help='Update metadata and add missing routes without replacing specialized wrappers.')
    args = parser.parse_args()
    manifest=build_manifest()
    for path in [ROOT/'starhub-web/src/pen/manifest.json', ROOT/'ip_actor_uniapp_x/pen/manifest.json']:
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
        if path.parent.parent.name=='ip_actor_uniapp_x':
            path.with_suffix('.js').write_text('export default '+json.dumps(manifest,ensure_ascii=False)+'\n')
    mobile=ROOT/'ip_actor_uniapp_x'
    if args.preserve_pages:
        pages_file = mobile / 'pages.json'
        config = json.loads(pages_file.read_text())
        indexed = {row['path']: row for row in config['pages']}
        for entry in manifest['mobile']:
            route = 'pages/' + entry['path'] + '/index'
            if route in indexed:
                indexed[route]['style']['navigationBarTitleText'] = entry['title']
                continue
            if entry['code'] != 'B41' or not (mobile / (route + '.uvue')).is_file():
                raise ValueError(f'Missing route wrapper: {route}')
            config['pages'].append({'path': route, 'style': {'navigationBarTitleText': entry['title']}})
        pages_file.write_text(json.dumps(config, ensure_ascii=False, indent=2) + '\n')
        return
    pages=[]
    for entry in manifest['mobile']:
        code=entry['path']
        path=mobile/'pages'/code/'index.uvue'
        path.parent.mkdir(parents=True,exist_ok=True)
        name='RecruitmentBoard' if entry['code']=='B41' else 'InvestorEntry' if entry['role']=='I' else 'PenPage'
        prop='' if name=='RecruitmentBoard' else f' code="{entry["code"]}"'
        path.write_text(f'<template>\n  <{name}{prop} />\n</template>\n'
                        f'<script setup lang="uts">\nimport {name} from "../../components/{name}.uvue"\n</script>\n')
        style={'navigationBarTitleText':entry['title']}
        if entry['role']=='A':
            style['navigationStyle']='custom'
        pages.append({'path':'pages/'+code+'/index','style':style})
    # Login first is deliberate: authenticated sessions immediately resume their role.
    pages.sort(key=lambda p: 0 if p['path']=='pages/x00/index' else 1)
    pages.append({'path':'pages/chat/index','style':{'navigationStyle':'custom','navigationBarTitleText':'对话问答','disableScroll':True}})
    pages.append({'path':'pages/share/index','style':{'navigationBarTitleText':'分享锐音场','enableShareAppMessage':True,'enableShareTimeline':True}})
    pages.append({'path':'pages/preferences/index','style':{'navigationBarTitleText':'个人关注'}})
    (mobile/'pages.json').write_text(json.dumps({'pages':pages,'globalStyle':{
        'navigationBarTextStyle':'black','navigationBarBackgroundColor':'#EAF1FC',
        'backgroundColor':'#EAF1FC','enableUcssReset':False}},ensure_ascii=False,indent=2)+'\n')
    from sync_artist_entry import main as sync_artist_entry
    sync_artist_entry(manifest)
    print('pen routes:',len(manifest['web']),'Web /',len(manifest['mobile']),'uni-app x')


if __name__=='__main__':
    main()
