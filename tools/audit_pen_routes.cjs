// Read-only rendered-route check. Uses local frontend builds and empty fixture data.
const fs=require('node:fs')
const path=require('node:path')
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const root=path.resolve(__dirname,'..')
const manifest=JSON.parse(fs.readFileSync(path.join(root,'starhub-web/src/pen/manifest.json')))
const group={B:'Organizer',I:'Investor',BR:'Brand',G:'Government',A:'Artist',C:'Audience',AD:'root',H:'Organizer',X:'Organizer'}
const sampleCodes={web:new Set(['B01','B02','B03D','B11','B12','B29','AD01','B41','BR08']),mobile:new Set(['B01','B02','B03','B04','B11','B12a','B12b','B13a','B30D','B41','BR08'])}
const adminAlias={AD01:'/users',AD02:'/admin/data',AD03:'/admin/project-grants'}
const mobileVisible='.pen-title,.login-page,.au-mobile,.gov-mobile,.ap-mobile,.ap-artist-setup,.bpm,.ivm,.entry-mobile,.rb,.qa-screen'

async function main(){
  const [web,mobile,output,screenshots]=process.argv.slice(2)
  if(!web || !mobile || !output)throw Error('Usage: node audit_pen_routes.cjs <local-web> <local-mobile> <report.json>')
  if([web,mobile].some(url=>!['localhost','127.0.0.1'].includes(new URL(url).hostname)))throw Error('Use isolated local frontends only')
  if(screenshots)fs.mkdirSync(screenshots,{recursive:true})
  const browser=await chromium.launch({channel:'chrome'})
  const records=[]
  try{
    await Promise.all(['web','mobile'].flatMap(platform=>Array.from({length:3},(_,worker)=>inspect(platform,worker))))
    records.sort((a,b)=>(a.platform+a.code).localeCompare(b.platform+b.code))
    fs.writeFileSync(output,JSON.stringify({scope:'Local frontends. Checks route entry, runtime errors, overflow, and explicit mobile admin rejection with synthetic empty API responses. No pixel or true device assertions.',records},null,2)+'\n')
    for(const platform of ['web','mobile']){
      const rows=records.filter(row=>row.platform===platform)
      console.log(platform,rows.length,'routes;',rows.filter(row=>row.rendered&&!row.overflow&&!row.errors.length).length,'rendered without errors/overflow')
      console.log(JSON.stringify(rows.filter(row=>!row.rendered||row.overflow||row.errors.length).map(row=>[row.code,row.rendered,row.overflow,row.errors])))
    }
  }finally{await browser.close()}

  async function inspect(platform,worker){
    const base=platform==='web'?web:mobile
    const context=await browser.newContext({reducedMotion:'reduce'})
    await context.route('**/*',async route=>{
      const request=route.request(), url=new URL(request.url())
      if(url.origin===new URL(base).origin && !url.pathname.startsWith('/api/'))return route.continue()
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'}
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers})
      const data=url.pathname.endsWith('/auth/captcha')?{captcha_id:'fixture',captcha_image:'data:image/svg+xml;base64,AA'}:
        url.pathname.endsWith('/artist-entry/manage/openings')?{projects:[],openings:[]}:
        url.pathname.endsWith('/workspaces/brand/audience')?{month:'2026-12',cities:[],people:0,intents:0}:
        /\/workspaces\/(brand|artist|government)$/.test(url.pathname)?{projects:[],venues:[],discovery:[],interests:[],favorites:[],personal:{}}:
        url.pathname.endsWith('/decision/workspace')?{projects:[],records:[],dates:[],stream:[],cities:[],shows:[],calendar:[],rules:[],reminders:[],checkins:[],growth:[],asset_matches:[]}:
        url.pathname.endsWith('/collaboration')?{items:[],projects:[],notifications:[],users:[],members:[],grants:[],versions:[],candidates:[]}:[]
      return route.fulfill({status:200,headers,json:{code:0,data}})
    })
    try{
      for(const [index,board] of manifest[platform].entries()){
        if(index%3!==worker)continue
        const page=await context.newPage()
        const errors=[]
        page.on('pageerror',e=>errors.push(e.message))
        let rendered=false, overflow=false, heading='', destination=''
        const webLogin=platform==='web'&&board.code==='X00', mobileAdmin=platform==='mobile'&&board.role==='AD'
        const url=platform==='web'?base.replace(/\/$/,'')+(webLogin?'/login':'/workbench/'+board.code):base.replace(/\/$/,'')+'/#/pages/'+board.path+'/index'
        try{
          await page.setViewportSize({width:board.width,height:board.height})
          await page.addInitScript(({platform,role,code})=>{
            const user={id:1,account:'qa',name:'验收账号',group_code:role,can_manage_users:role==='root'},tenant={id:1,name:'验收空间'}
            const vals={login:'true',token:'local-pen-audit',user,tenant}
            localStorage.clear()
            if(code==='X00')return
            for(const [key,value] of Object.entries(vals)){
              localStorage.setItem('starhub-'+key,platform==='mobile'?JSON.stringify({type:typeof value,data:value}):
                typeof value==='string'?value:JSON.stringify(value))
            }
          },{platform,role:group[board.role],code:board.code})
          await page.goto(url,{waitUntil:'domcontentloaded',timeout:10000})
          const selector=platform==='web'?
            (webLogin?'input':`[data-pen-code="${board.code}"]` + (adminAlias[board.code]?',.workspace-content form,.workspace-content h2':'')):mobileVisible
          await page.locator(selector).first().waitFor({state:'visible',timeout:2400})
          destination=new URL(page.url()).pathname+new URL(page.url()).hash
          if(mobileAdmin) rendered=/缺少当前页面权限|登录/.test(await page.locator('body').innerText())
          else rendered=platform==='web'
            ? (webLogin?destination.startsWith('/login'):destination.startsWith('/workbench/'+board.code)||destination.startsWith(adminAlias[board.code]||'/__no_alias'))
            : destination.includes('/pages/'+board.path+'/index')||destination.includes('/pages/chat/index')
          heading=(await page.locator('h2,.pen-title,.qa-intro-title,.bpm-title,.ivm-title,.rb-title').first().textContent({timeout:450}).catch(()=>''))?.trim()||''
          overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)
          if(screenshots && sampleCodes[platform].has(board.code))await page.screenshot({
            path:path.join(screenshots,platform+'-'+board.code+'.png'),animations:'disabled',
          })
        }catch{
          destination=new URL(page.url()).pathname+new URL(page.url()).hash
        }
        records.push({platform,code:board.code,role:board.role,rendered,overflow,heading,destination,errors,expected:mobileAdmin?'权限拦截':'页面入口'})
        await page.close()
      }
    }finally{await context.unrouteAll({behavior:'ignoreErrors'});await context.close()}
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1})
