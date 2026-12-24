const fs=require('node:fs')
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || '/Users/bytedance/.npm/_npx/31e32ef8478fbf80/node_modules/playwright')
const path=require('node:path')
let browser
;(async()=>{
 const base=process.argv[2] || 'http://127.0.0.1:5174'
 const sessions=JSON.parse(fs.readFileSync('/tmp/ruiyin-pen-qa-sessions.json','utf8'))
 const manifest=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../starhub-web/src/pen/manifest.json')))
 const out=path.resolve(__dirname,'../../deliverables/锐音场-uni-app-x替换/验收')
 fs.mkdirSync(out,{recursive:true})
 browser=await chromium.launch({headless:true,channel:'chrome'});const page=await browser.newPage({viewport:{width:1440,height:1000}})
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 const statuses=[];page.on('response',r=>{if(r.url().includes('/api/'))statuses.push({status:r.status(),path:new URL(r.url()).pathname})})
 await page.goto(base+'/login');await page.locator('.login-panel').waitFor()
 await page.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{}))))
 await page.screenshot({path:path.join(out,'web-login.png'),fullPage:true})
 const groupMap={Organizer:'B',Investor:'I',Brand:'BR',Government:'G',Artist:'A',Audience:'C',root:'AD'}
 const checks=[]
 for(const s of sessions){
  await page.evaluate(s=>{localStorage.clear();localStorage.setItem('starhub-login','true');localStorage.setItem('starhub-token',s.token);localStorage.setItem('starhub-user',JSON.stringify(s.user));localStorage.setItem('starhub-tenant',JSON.stringify(s.current_tenant));if(s.project_id)localStorage.setItem('ruiyin:project:'+s.user.id+':'+s.current_tenant.id,String(s.project_id))},s)
  const prefix=groupMap[s.user.group_code]
  for(const screen of manifest.web.filter(p=>p.role===prefix && !/D$|F\d+$|V\d+$/.test(p.code))){
    await page.goto(base+'/workbench/'+screen.code)
    await page.locator('[data-pen-code="'+screen.code+'"]').first().waitFor({timeout:20000})
    await page.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{}))))
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)
    checks.push({code:screen.code,role:prefix,overflow})
    if(['B01','B02','B12','B29','AD01','I01','G02'].includes(screen.code))await page.screenshot({path:path.join(out,'web-'+screen.code+'.png'),fullPage:true})
  }
 }
 const b=sessions.find(s=>s.user.group_code==='Organizer')
 if(b){await page.evaluate(s=>{localStorage.setItem('starhub-token',s.token);localStorage.setItem('starhub-user',JSON.stringify(s.user));localStorage.setItem('starhub-tenant',JSON.stringify(s.current_tenant))},b);await page.setViewportSize({width:390,height:844});await page.goto(base+'/workbench/B02');await page.locator('.pen-intent').waitFor();checks.push({code:'B02-narrow',overflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)});await page.screenshot({path:path.join(out,'web-narrow.png'),fullPage:true})}
 const result={base,checks,errors,statuses,scope:'真实线上接口，只读访问现有账号和项目；不提交业务表单。'}
 fs.writeFileSync(path.join(out,'web-audit.json'),JSON.stringify(result,null,2))
 console.log(JSON.stringify({routes:checks.length,overflows:checks.filter(c=>c.overflow),errors,statuses:[...new Set(statuses.map(s=>s.status))]}))
 await browser.close()
 if(errors.length || checks.some(c=>c.overflow))process.exitCode=1
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{await browser?.close()})
