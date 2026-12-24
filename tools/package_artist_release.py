"""Route an artist-only frontend release without replacing other role bundles."""
import json
import re
import shutil
from pathlib import Path


def wrap(base_html, artist_html, mobile):
    script = r'<script type="module" crossorigin src="([^"]+)"></script>'
    css = r'<link rel="stylesheet" crossorigin href="([^"]+)">'
    def refs(doc):
        return [re.search(script, doc)[1], re.search(css, doc)[1]]
    composite='id="brand-release-resources"' in base_html
    before, after = (None if composite else refs(base_html)), refs(artist_html)
    loader = """<script type="module">
const mobile=MOBILE,apps=APPS;
function artistPage(){
 try{
  let user=JSON.parse(localStorage.getItem('starhub-user')||'null');
  if(mobile && user?.type==='object')user=user.data;
  if(user?.group_code!=='Artist'||user.can_manage_users)return false;
  const page=(mobile?location.hash.slice(1):location.pathname).split('?')[0].replace(/\\/+$/,'')||'/';
  return mobile ? /^\\/pages\\/a(?:01|02|03|04|06|07|08|09|10(?:-d)?)\\/index$/.test(page)
    : page==='/'||/^\\/performer\\/(profile|community|opportunities)$/.test(page)||/^\\/workbench\\/A(?:01|02|03|04|06|07|08|09|10D?)$/.test(page);
 }catch{return false}
}
const chosen=artistPage();let moving=false;
function check(){if(!moving&&artistPage()!==chosen){moving=true;location.reload()}}
for(const method of ['pushState','replaceState']){const orig=history[method];history[method]=function(...args){const result=orig.apply(this,args);queueMicrotask(check);return result}}
addEventListener('popstate',check);addEventListener('hashchange',check);addEventListener('storage',check);
const [entry,style]=apps[Number(chosen)],link=document.createElement('link');link.rel='stylesheet';link.href=style;document.head.append(link);
await import(entry);
</script>""".replace('MOBILE',json.dumps(mobile)).replace('APPS',json.dumps([before,after]))
    if composite:
        pattern=r'<script type="module">([\s\S]*?)</script>'
        baseline=re.search(pattern,base_html)[1]
        assert 'await import(src)' in baseline
        loader=loader.replace('const [entry,style]', 'if(!chosen){'+baseline+'}else{const [entry,style]').replace('await import(entry);','await import(entry);}')
        if mobile:loader=loader.replace('await import(entry);',"const uni=document.createElement('link');uni.rel='stylesheet';uni.href='/h5/assets/uni.cda1726c.css';document.head.append(uni);await import(entry);")
        return re.sub(pattern,lambda _:loader,base_html,count=1)
    return re.sub(css,'',re.sub(script,lambda _:loader,base_html,count=1),count=1)


def package(baseline, built, dest):
    for variant, sub in [('web',''),('h5','h5')]:
        source=built/variant
        out=dest/sub
        out.mkdir(exist_ok=True,parents=True)
        shutil.copytree(source/'assets',out/'assets',dirs_exist_ok=True)
        (out/'index.html').write_text(wrap((baseline/(variant+'.html')).read_text(),(source/'index.html').read_text(),bool(sub)))

if __name__=='__main__':
    import sys
    package(*map(Path,sys.argv[1:]))
