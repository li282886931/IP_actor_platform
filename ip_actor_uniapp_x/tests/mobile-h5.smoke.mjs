// Run with H5_OUTPUT_DIR and PLAYWRIGHT_MODULE set after compiling the app.
import assert from 'node:assert/strict'
import {createReadStream, statSync} from 'node:fs'
import {createServer} from 'node:http'
import {createRequire} from 'node:module'
import {extname, resolve, sep} from 'node:path'
import manifest from '../pen/manifest.js'

const root=resolve(process.env.H5_OUTPUT_DIR || '/tmp/ruiyin-uniapp-build/h5')
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'}
const server=createServer((req,res)=>{
  const path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname)
  const file=path===root ? resolve(root,'index.html') : path
  if(!file.startsWith(root+sep) || !statSync(file,{throwIfNoEntry:false})?.isFile()){
    res.writeHead(404).end();return
  }
  res.setHeader('Content-Type',mime[extname(file)] || 'application/octet-stream')
  createReadStream(file).pipe(res)
})
await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject))
const base='http://127.0.0.1:'+server.address().port
const role={AD:'Admin',A:'Artist',B:'Organizer',BR:'Brand',C:'Audience',G:'Government',H:'Organizer',I:'Investor',X:'Organizer'}
let browser
const failures=[]
let checked=0, chatChecks=0
try{
  browser=await chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome',headless:true})
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  // Use an isolated session and empty responses; this checks rendered routes, not backend entitlements.
  await page.addInitScript(()=>{
    const group=new URL(location.href).searchParams.get('role')
    const put=(key,data)=>localStorage.setItem(key,JSON.stringify({type:typeof data,data}))
    if(group){put('starhub-token','local-layout-test');put('starhub-user',{id:1,group_code:group});put('starhub-tenant',{id:1});put('ruiyin:project:1:1',1)}
    else{['starhub-token','starhub-user','starhub-tenant','ruiyin:project:1:1'].forEach(key=>localStorage.removeItem(key))}
  })
  await page.route('https://ruiyinchang.com/api/**',async route=>{
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,OPTIONS','access-control-allow-headers':'*'}
    if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers});return}
    if(route.request().method()!=='GET'){await route.abort();return}
    await route.fulfill({json:{code:0,data:[]},headers})
  })
  let errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  async function check(board, width){
    errors=[]
    const login=board.code==='X00'
    const assistant=/D$|F\d+$|V\d+$/.test(board.code) && !['B02D','B02F1'].includes(board.code)
    try{
      await page.goto(base+'/?role='+(login?'':role[board.role])+'&case='+board.code+'-'+width+'#/pages/'+board.path+'/index',{waitUntil:'domcontentloaded'})
      if(assistant){
        const chat=page.locator('.qa-screen')
        await chat.waitFor({timeout:5000})
        const box=await chat.boundingBox()
        assert.deepEqual(box,{x:0,y:0,width,height:844})
        assert.equal(await page.locator('.qa-send').isVisible(),true)
        chatChecks++
      }else{
        await page.locator('.pen-title').last().waitFor({timeout:5000})
        assert.equal(await page.locator('.qa-screen').count(),0)
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false)
      }
      assert.deepEqual(errors,[])
      checked++
    }catch(error){failures.push({code:board.code,width,route:new URL(page.url()).hash,error:error.message})}
  }
  for(const board of manifest.mobile) await check(board,390)
  for(const width of [320,430]){
    await page.setViewportSize({width,height:844})
    for(const code of ['B01','B02','B03','B04','B11','B12','B30D']) await check(manifest.mobile.find(board=>board.code===code),width)
  }
}finally{
  await browser?.close()
  await new Promise(resolve=>server.close(resolve))
}
console.log(JSON.stringify({checked,chatChecks,failures},null,2))
assert.equal(failures.length,0)
