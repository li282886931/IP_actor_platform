const fs=require('node:fs'),path=require('node:path')
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || '/Users/bytedance/.npm/_npx/31e32ef8478fbf80/node_modules/playwright')
let browser
;(async()=>{
 const out=path.resolve(__dirname,'../../deliverables/锐音场-uni-app-x替换/验收'),base='http://127.0.0.1:5175'
 fs.mkdirSync(out,{recursive:true})
 browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:390,height:844}})
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.goto(base+'/#/pages/x00/index');await page.getByText('登录锐音场',{exact:true}).waitFor({timeout:20000})
 await page.screenshot({path:path.join(out,'uni-login.png'),fullPage:true})
 const s=JSON.parse(fs.readFileSync('/tmp/ruiyin-pen-qa-sessions.json','utf8')).find(s=>s.user.group_code==='Organizer')
 await page.evaluate(s=>{const save=(key,value)=>localStorage.setItem(key,typeof value==='string'?value:JSON.stringify({type:typeof value,data:value}));save('starhub-token',s.token);save('starhub-user',s.user);save('starhub-tenant',s.current_tenant);if(s.project_id)save('ruiyin:project:'+s.user.id+':'+s.current_tenant.id,s.project_id)},s)
 const checks=[]
 for(const code of ['b01','b02','b12','b29','b02c','b10']){
  await page.goto(base+'/#/pages/'+code+'/index');await page.locator('.pen-title').first().waitFor({timeout:20000})
  checks.push({code,overflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)})
  await page.screenshot({path:path.join(out,'uni-'+code+'.png'),fullPage:true})
 }
 await page.goto(base+'/#/pages/b02/index');await page.getByText('说说你的演出想法',{exact:true}).waitFor();const input=page.locator('.pen-field input').first();await input.fill('界面验收草稿');
 await page.reload();await input.waitFor();if(await input.inputValue()!=='界面验收草稿')throw new Error('草稿刷新未保留')
 const result={base,checks,errors,draftRestored:true,scope:'官方uni-app x H5产物、真实接口，只保存本机草稿，不提交项目。'}
 fs.writeFileSync(path.join(out,'uni-audit.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result))
 await browser.close();if(errors.length || checks.some(c=>c.overflow))process.exitCode=1
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{await browser?.close()})
