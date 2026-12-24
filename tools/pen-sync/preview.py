from pathlib import Path
import json, subprocess, re
from PIL import Image, ImageDraw, ImageFont
HERE=Path(__file__).parent
OUT=Path('/Users/bytedance/IP_actor_platform/deliverables/锐音场全面核对原型')
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Unicode.ttf',18)
for mode,label in [('web','Web后台'),('mobile','小程序')]:
    idx=json.loads((HERE/f'{mode}-index.json').read_text())
    idx=[[x.strip() for x in row] for row in idx]
    (HERE/f'{mode}-index.json').write_text(json.dumps(idx,ensure_ascii=False))
    dest=OUT/f'{label}-单屏'
    for p in list(dest.glob('*.png')):
        q=p.with_name(p.stem.strip()+'.png')
        if p!=q:p.replace(q)
    missing=[row for row in idx if not (dest/(row[1]+'.png')).exists()]
    if missing:
        code='for(const [id,name] of '+json.dumps(missing,ensure_ascii=False)+'){Export([id],"png",'+json.dumps(str(dest))+',{scale:1})}'
        result=subprocess.run(['pen','interactive','--in',str(OUT/f'锐音场-{label}-全面核对.pen')],input='execute('+json.dumps({'description':'补齐分组清单导出','input':code},ensure_ascii=False)+')\nexit()\n',capture_output=True,text=True,check=True)
        (HERE/f'{mode}-missing.log').write_text(result.stdout)
        for id,name in missing:(dest/(id+'.png')).replace(dest/(name+'.png'))
    names=[name for _,name in idx]
    assert len(list(dest.glob('*.png')))==len(idx),(label,len(list(dest.glob('*.png'))),len(idx))
    for _,name in idx:assert (dest/(name+'.png')).exists(),name
    selected=[p for p in dest.glob('*.png') if p.stem.startswith(('B02','B27 ','B28 ','B29 ','AD07','AD08','AD19 ','AD23 ','AD26 ','AD06 ','B11 ','B12 '))]
    selected.sort()
    cw,ch=(680,410) if mode=='web' else (390,844)
    cols=3 if mode=='web' else 4
    canvas=Image.new('RGB',(cols*(cw+20)+20,((len(selected)+cols-1)//cols)*(ch+46)+20),'#E8EEF6')
    draw=ImageDraw.Draw(canvas)
    for i,p in enumerate(selected):
        x=20+(i%cols)*(cw+20);y=20+(i//cols)*(ch+46)
        draw.text((x,y),p.stem,font=font,fill='#173250')
        canvas.paste(Image.open(p).convert('RGB').resize((cw,ch)),(x,y+29))
    canvas.save(OUT/f'{label}-本次更新预览.png')
    print(label,len(idx),'all exports complete;',len(selected),'preview screens')
