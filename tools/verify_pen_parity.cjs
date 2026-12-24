const assert = require('node:assert/strict')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const [origin] = process.argv.slice(2)
const address = new URL(origin)
if (!['localhost','127.0.0.1'].includes(address.hostname)) throw Error('Use a local test build')
const button = (page,mobile,text) => mobile ? page.locator('uni-button').filter({hasText:new RegExp('^'+text+'$')}) : page.getByRole('button',{name:text,exact:true})

async function main() {
  const browser = await chromium.launch({channel:'chrome'})
  const opening = {id:12,title:'浏览器验收招募',status:'open',revision:2,formats:['独唱'],source_url:'https://example.org/call'}
  const applicant = {id:4,revision:1,status:'delivered',card:{name:'验收艺人',city:'成都',format:'独唱'},reason:'档期可用',available:'周末'}
  const project = {id:3,name:'浏览器验收项目',can_collaborate:true,city:'成都'}
  try {
    for(const mobile of [false,true]) {
      await scenario(mobile,'Organizer',mobile?'/h5/#/pages/b41/index':'/workbench/B41',async (page,writes)=>{
        await page.getByText('招募工作台',{exact:true}).waitFor()
        await button(page,mobile,'已结束').click()
        assert.equal(await page.getByText(/浏览器验收招募/).count(),0)
        await button(page,mobile,'公开中').click()
        await button(page,mobile,'处理收到的申请').click()
        await page.getByText(/验收艺人/).waitFor()
        await button(page,mobile,'发出邀请').click()
        await page.locator('textarea').last().fill('请确认档期与报酬')
        await button(page,mobile,'确认处理').click()
        await page.getByText('已更新艺人回执。').waitFor()
        assert.equal(writes.length,1)
        assert.equal(writes[0].body.action,'invited')
        assert.equal(writes[0].body.revision,1)
      })
      await scenario(mobile,'Brand',mobile?'/h5/#/pages/br08/index':'/workbench/BR08',async(page,writes)=>{
        await page.getByText('目标客群',{exact:true}).waitFor()
        if(mobile){
          const rows=await page.locator('.bpm-steps uni-button').evaluateAll(buttons=>buttons.map(b=>Math.round(b.getBoundingClientRect().top)))
          assert.equal(rows.length,6)
          assert.equal(new Set(rows.slice(0,3)).size,1)
          assert.equal(new Set(rows.slice(3)).size,1)
          assert.ok(rows[3]>rows[0])
        }
        if(mobile) await button(page,mobile,'城市触达').click()
        else await page.getByRole('checkbox',{name:'城市触达'}).check()
        await button(page,mobile,'保存草稿').click()
        await page.getByText('筛选草稿已保存在此设备。').waitFor()
        const saved=await page.evaluate(isMobile=>{
          const stored=JSON.parse(localStorage.getItem('ruiyin:brand-match:1:2'))
          return isMobile?stored?.data:stored
        },mobile)
        assert.deepEqual(saved.goals,['城市触达'])
        assert.equal(writes.length,0)
      })
      await scenario(mobile,'Brand',mobile?'/h5/#/pages/b41/index':'/workbench/B41',async(page,writes,reads)=>{
        if(mobile) await page.getByText('缺少当前页面权限',{exact:true}).waitFor()
        else await page.waitForURL(url=>url.pathname!=='/workbench/B41')
        assert.equal(reads.filter(path=>path.includes('/artist-entry/manage')).length,0)
        assert.equal(writes.length,0)
      })
      console.log((mobile?'H5':'Web')+': recruitment invitation, brand draft and cross-role rejection passed')
    }
  } finally { await browser.close() }

  async function scenario(mobile,role,path,check) {
    const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1360,height:940}})
    const writes=[],reads=[]
    try {
      await context.addInitScript(({mobile,role})=>{
        for(const [key,value] of Object.entries({login:'true',token:'local-pen-audit',user:{id:1,account:'qa',name:'验收账号',group_code:role},tenant:{id:2,name:'验收空间'}})){
          if(!localStorage.getItem('starhub-'+key))localStorage.setItem('starhub-'+key,mobile?JSON.stringify({type:typeof value,data:value}):typeof value==='string'?value:JSON.stringify(value))
        }
      },{mobile,role})
      await context.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url()), endpoint=url.pathname
        if(url.origin===address.origin&&!endpoint.startsWith('/api/'))return route.continue()
        const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'}
        if(req.method()==='OPTIONS')return route.fulfill({status:204,headers})
        if(req.method()!=='GET')writes.push({endpoint,body:req.postDataJSON()});else reads.push(endpoint)
        const data=endpoint.endsWith('/manage/openings')?{projects:[project],openings:[opening]}:
          endpoint.endsWith('/openings/12/applications')?[applicant]:
          endpoint.endsWith('/workspaces/brand')?{projects:[project],discovery:[],favorites:[],interests:[],personal:{}}:
          endpoint.endsWith('/decision/workspace')?{projects:[project],records:[],rules:[]}:
          endpoint.endsWith('/collaboration')?{items:[],projects:[project],notifications:[]}:[]
        return route.fulfill({headers,json:{code:0,data}})
      })
      const page=await context.newPage()
      page.setDefaultTimeout(7000)
      await page.goto(address.origin+path,{waitUntil:'domcontentloaded'})
      await check(page,writes,reads)
    } finally { await context.unrouteAll({behavior:'ignoreErrors'}); await context.close() }
  }
}
main().catch(error=>{console.error(error);process.exitCode=1})
