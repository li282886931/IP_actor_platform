"""Compare every rendered page to its source; never infer fidelity from page count."""
import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import pymupdf as fitz

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT/'deliverables/锐音场-自动报告模板规范/原始模板'
PAIRS = {
    'R02-艺人评估-原稿逐页版': SOURCE/'12_拾光影歌云南站候选艺人综合评估报告.pdf',
    'R03-可行性研究-原稿逐页版': SOURCE/'拾光影歌昆明站_可行性研究报告_v4.pdf',
    '财务数据决策表-原稿逐页版': SOURCE/'拾光影歌昆明站_财务数据决策表_v4.pdf',
    'R04-二选一决策-原稿保真版': ROOT/'output/word-layout/native-current/拾光影歌昆明站_二选一决策_定稿v6.pdf',
}


def characters(page, source=False):
    result=[]
    for block in page.get_text('rawdict')['blocks']:
        for line in block.get('lines',[]):
            if source and abs(line['dir'][1])>.01:continue
            for span in line['spans']:
                if source and span['font']=='STSong':continue
                result.extend((c['c'],c['origin']) for c in span['chars'] if not c['c'].isspace())
    return result


def page_metrics(original, rendered):
    a,b=characters(original,True),characters(rendered)
    ca,cb=Counter(c for c,_ in a),Counter(c for c,_ in b)
    missing=ca-cb
    points=defaultdict(list)
    for c,xy in b:points[c].append(xy)
    deltas=[]
    for c,xy in a:
        if c in points:deltas.append(float(np.min(np.linalg.norm(np.asarray(points[c])-np.asarray(xy),axis=1))))
    return {'source_characters':len(a),'rendered_characters':len(b),
            'missing_characters':dict(missing),'text_coverage':round(1-sum(missing.values())/max(1,len(a)),6),
            'position_distance_median_pt':round(float(np.median(deltas)),3) if deltas else None,
            'position_distance_p95_pt':round(float(np.percentile(deltas,95)),3) if deltas else None,
            'source_size_pt':list(original.rect)[2:],'rendered_size_pt':list(rendered.rect)[2:]}


def verify(folder):
    folder=Path(folder);comparison=fitz.open();results={}
    for stem,path in PAIRS.items():
        original=fitz.open(path);rendered=fitz.open(folder/'渲染复核'/f'{stem}.pdf')
        data={'source_pages':len(original),'word_pages':len(rendered),'pages':[]}
        for i in range(min(len(original),len(rendered))):
            metrics=page_metrics(original[i],rendered[i]);metrics['page']=i+1;data['pages'].append(metrics)
            w,h=original[i].rect.width,original[i].rect.height
            out=comparison.new_page(width=w*2+30,height=h+35)
            out.insert_text((10,20),f'{stem[:3]} / Page {i+1} / SOURCE',fontsize=10)
            out.insert_text((w+20,20),'EDITABLE WORD RENDER',fontsize=10)
            # Comparison pages are visual proof only. Rasterize them to avoid
            # copying dangling font/resource references from historical PDFs.
            out.insert_image(fitz.Rect(0,35,w,h+35),pixmap=original[i].get_pixmap(matrix=fitz.Matrix(1.5,1.5)))
            out.insert_image(fitz.Rect(w+30,35,w*2+30,h+35),pixmap=rendered[i].get_pixmap(matrix=fitz.Matrix(1.5,1.5)))
        results[stem]=data
    native=folder/'R04-二选一决策-原稿保真版.docx'
    results['native_docx_unchanged']=hashlib.sha256(native.read_bytes()).digest()==hashlib.sha256((SOURCE/'拾光影歌昆明站_二选一决策_定稿v6.docx').read_bytes()).digest()
    comparison.save(folder/'逐页对照.pdf',garbage=4,deflate=True)
    (folder/'分页与正文核验.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
    return results


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('folder');args=parser.parse_args()
    for key,value in verify(args.folder).items():
        if isinstance(value,dict):
            print(key,value['source_pages'],value['word_pages'],
                  'coverage',min(p['text_coverage'] for p in value['pages']),
                  'p95',max(p['position_distance_p95_pt'] or 0 for p in value['pages']))
        else:print(key,value)
