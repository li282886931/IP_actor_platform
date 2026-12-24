"""Select a brand-only release without replacing the bundles for other roles."""
import json
import re
from pathlib import Path

def entry(base, brand, mobile=False):
    def assets(doc):
        js = re.findall(r'<script\b[^>]*\bsrc="([^"]+)"[^>]*></script>',doc)
        css = re.findall(r'<link\b(?=[^>]*rel="stylesheet")[^>]*href="([^"]+)"[^>]*>',doc)
        if len(js)!=1 or not css: raise ValueError('unexpected entry format')
        return [js[0],css]
    bundles = json.dumps([assets(base),assets(brand)], ensure_ascii=False,separators=(',',':'))
    stripped=re.sub(r'<script\b[^>]*\bsrc="[^"]+"[^>]*></script>|<link\b(?=[^>]*rel="stylesheet")[^>]*>','',base)
    script="""<script type="module">
const bundles=BUNDLES;
function isBrand(){try{const raw=JSON.parse(localStorage.getItem('starhub-user')||'null');const u=raw?.type==='object'?raw.data:raw;return !!localStorage.getItem('starhub-token') && u?.group_code==='Brand' && !u.can_manage_users}catch{return false}}
const brand=isBrand(), [src,styles]=bundles[Number(brand)];
for(const href of styles){const l=document.createElement('link');l.rel='stylesheet';l.href=href;document.head.append(l)}
const sync=()=>{if(isBrand()!==brand)location.reload()};
window.addEventListener('storage',sync);window.addEventListener('hashchange',sync);window.addEventListener('pageshow',sync);
const watch=new MutationObserver(sync);watch.observe(document.getElementById('ROOT'),{childList:true,subtree:true});
await import(src);
</script>""".replace('BUNDLES',bundles).replace('ROOT','app' if mobile else 'root')
    # Inert templates also keep the complete static resource list discoverable by release checks.
    resources='<template id="brand-release-resources">'+''.join(
        '<link href="'+path+'">' for doc in (base,brand) for path in [assets(doc)[0],*assets(doc)[1]])+'</template>'
    return stripped.replace('</body>',resources+script+'</body>')
