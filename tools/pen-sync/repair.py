from pathlib import Path
import subprocess,json,sys
HERE=Path(__file__).parent
OUT=Path('/Users/bytedance/IP_actor_platform/deliverables/锐音场全面核对原型')
mode=sys.argv[1];label='Web后台' if mode=='web' else '小程序'
src=Path('/tmp/rypen.0QeZjC/shared.js').read_text()
src+='\n'+(HERE/'screens.js').read_text().split('function wscreen')[0]
if mode=='web':
    src+='''const n=existing('B02 ');const q=Get(n.id,{depth:1}).children.find(c=>c.name==='创建项目表单');Update(n.id,{placeholder:true});for(const c of Get(q.id,{depth:1}).children){if(c.type==='text'&&c.content.startsWith('已落实资金'))Delete(c.id);if(c.type==='text'&&c.content==='报批 · 安全 · 资金 · 制作 · 履约 · 票务')Update(c.id,{y:612});if(c.type==='text'&&c.content==='核对更多演唱会条件 →')Update(c.id,{y:575});if(c.type==='rectangle'&&c.x===24&&c.y===548)Update(c.id,{y:565});}input(q.id,'已落实资金（元）','手填金额 / 上传到账凭证',24,495,340);tx(q.id,'预算上限不代表到账；勾选后需上传报价、协议或回执。',384,507,310,12);Update(n.id,{placeholder:false});const a=existing('AD06 ');Update(a.id,{placeholder:true});const nodes=Get(a.id,{depth:1}).children;const z=nodes.find(c=>c.type==='frame'&&c.y>640);for(const c of nodes)if((c.type==='text'&&c.y===701)||(c.type==='text'&&c.y===719)||(c.type==='text'&&c.y===723)||(c.type==='rectangle'&&c.y===709))Delete(c.id);if(z){for(const c of Get(z.id,{depth:1}).children)Delete(c.id);tx(z.id,'授权、资金、性能与经营主张需逐项验收；13项接入验证 + 4项口径确认。',18,13,720,12);m(z.id,'来源：v5 / 补充说明书 / 会议 / 融资BP；原始条款见任务详情',18,55,11);btn(z.id,'接入与确认待办',748,43,325);}Update(a.id,{placeholder:false});'''
else:
    src+='''const n=existing('B11 ');Update(n.id,{placeholder:true});const q=Get(n.id,{depth:1}).children.find(c=>c.name==='获取结果与来源');Update(q.id,{height:200});Update(n.id,{placeholder:false});const a=existing('AD06 ');Update(a.id,{placeholder:true});const nodes=Get(a.id,{depth:1}).children;for(const c of nodes)if((c.type==='text'&&c.y===679)||(c.type==='text'&&c.y===722)||(c.type==='rectangle'&&c.y===712))Delete(c.id);const z=nodes.find(c=>c.name==='功能边界');for(const c of Get(z.id,{depth:1}).children)Delete(c.id);Update(z.id,{y:650,height:94});h(z.id,'13项接入验证 + 4项口径确认',14,10,13);m(z.id,'授权、资金、性能与经营主张需逐项验收。',14,35,10);b(z.id,14,57,326,30,C.ice,7);t(z.id,'接入与确认待办 17项 →',26,65,12,C.blue,'600');Update(a.id,{placeholder:false});'''
target=OUT/f'锐音场-{label}-全面核对.pen'
cmd='execute('+json.dumps({'description':'修正底部入口拥挤并补充实际资金输入','input':src},ensure_ascii=False)+')\nsave()\nexit()\n'
r=subprocess.run(['pen','interactive','--in',str(target),'--out',str(target)],input=cmd,capture_output=True,text=True,check=True)
(HERE/f'{mode}-repair.log').write_text(r.stdout)
assert 'Error' not in r.stdout,r.stdout[-2000:]
idx=json.loads((HERE/f'{mode}-index.json').read_text())
rows=[s for s in idx if s[1].startswith(('B02 ','B11 ','AD06 '))]
dest=OUT/f'{label}-单屏'
code='for(const [id,name] of '+json.dumps(rows,ensure_ascii=False)+'){Export([id],"png",'+json.dumps(str(dest))+',{scale:1})}'
r=subprocess.run(['pen','interactive','--in',str(target)],input='execute('+json.dumps({'description':'导出修正后的画面','input':code},ensure_ascii=False)+')\nexit()\n',capture_output=True,text=True,check=True)
for id,name in rows:(dest/(id+'.png')).replace(dest/(name+'.png'))
print(label,'repaired',len(rows),'screens')
