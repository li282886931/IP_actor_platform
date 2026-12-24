// Run against an isolated candidate container or the public entry after rollout.
import assert from 'node:assert/strict'
const origin=new URL(process.argv[2]).origin
const desktop='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0 Safari/537.36'
const iphone='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Safari/604.1'
const android='Mozilla/5.0 (Linux; Android 14; Pixel) Chrome/131.0 Mobile Safari/537.36 MicroMessenger/8.0'
const wechat='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 MicroMessenger/3.9.12 WindowsWechat'
async function get(path,ua) {return fetch(origin+path,{headers:{'User-Agent':ua},redirect:'manual',signal:AbortSignal.timeout(15000)})}
for(const [path,ua,target] of [['/',iphone,'/h5/'],['/login?from=link',android,'/h5/?from=link'],['/?from=timeline',wechat,'/h5/?from=timeline'],['/calendar',wechat,'/h5/'],['/h5',desktop,'/h5/']]){
  const r=await get(path,ua);assert.equal(r.status,302,path);assert.equal(new URL(r.headers.get('location'),origin).href,origin+target)
  if(path!=='/h5'){assert.match(r.headers.get('vary')||'',/User-Agent/i);assert.match(r.headers.get('cache-control')||'',/no-store/)}
}
for(const [path,ua,id] of [['/',desktop,'root'],['/q/route-check',iphone,'root'],['/q/route-check',wechat,'root'],['/h5/',wechat,'app'],['/h5/',iphone,'app'],['/h5/',desktop,'app']]){
  const r=await get(path,ua);assert.equal(r.status,200,path);const html=await r.text();assert.ok(html.includes('id="'+id+'"'),path)
  if(id==='app'){const assets=[...html.matchAll(/(?:src|href)="(\/h5\/assets\/[^"]+)"/g)];assert.ok(assets.length>=3)
    for(const [,asset] of assets){const a=await get(asset,ua);assert.equal(a.status,200,asset);assert.doesNotMatch(a.headers.get('content-type')||'',/text\/html/)}}
}
assert.equal((await get('/h5/assets/missing-file.js',iphone)).status,404)
assert.equal((await get('/api/ping',iphone)).status,200)
console.log('Mobile routing, desktop, public questionnaire entry, H5 resources and API checks passed.')
