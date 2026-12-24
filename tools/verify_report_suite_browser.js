async (page) => {
  await page.addInitScript(() => {
    localStorage.setItem('starhub-login','true');
    localStorage.setItem('starhub-token','browser-fixture');
    localStorage.setItem('starhub-user',JSON.stringify({id:1,group_code:'Organizer',account:'验收主办方'}));
    localStorage.setItem('starhub-tenant',JSON.stringify({id:1,name:'验收空间'}));
  });
  let generated=false, downloads=0, analyses=0;
  const suite={id:1,version_id:1,status:'completed',data_status:'数据待补齐',files:[
    ['R01','市场背调与数据统计'],['R02','艺人评估与项目分析报告'],['R03','项目可行性研究报告'],
    ['R04','团队及领导汇报文件'],['R05','优化与执行方案']
  ].map(([key,title])=>({key,title,name:title+(key==='R01'?'.xlsx':'.docx'),status:'completed',...(key==='R01'?{}:{preview_status:'completed'})}))};
  await page.route('http://127.0.0.1:8000/**', async route => {
    const path=new URL(route.request().url()).pathname;
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
    if(route.request().method()==='OPTIONS') return route.fulfill({status:204,headers});
    let data=[];
    if(path==='/projects/1') data={id:1,name:'报告功能验收项目',city:'杭州',type:'concert',ticket_tiers:[]};
    if(path.endsWith('/report-suites')) data=generated?[suite]:[];
    if(path.endsWith('/analyze')) {generated=true;analyses++;data={result:{report_suite:suite}};}
    if(path.endsWith('/download')) {downloads++;return route.fulfill({body:'browser-download-fixture',headers:{...headers,'Content-Type':'application/zip'}});}
    await route.fulfill({json:{code:0,data},headers});
  });
  await page.setViewportSize({width:1440,height:1000});
  await page.goto('http://127.0.0.1:5173/projects/1');
  const heading=page.getByRole('heading',{name:'自动分析与报告'});
  await heading.waitFor();
  await page.getByRole('button',{name:'分析并生成五份报告'}).click();
  await page.getByRole('button',{name:'打包下载'}).waitFor();
  const report=page.locator('article').filter({has:heading});
  await report.scrollIntoViewIfNeeded();
  if(await report.getByRole('listitem').count()!==5) throw new Error('Five files missing');
  await report.screenshot({path:'deliverables/锐音场-自动报告接入-Web.png'});
  const download=page.waitForEvent('download');
  await report.getByRole('button',{name:'打包下载'}).click();
  const file=await download;
  if(file.suggestedFilename()!=='锐音场-五份报告.zip') throw new Error('Archive filename incorrect');
  await page.setViewportSize({width:390,height:844});
  await report.scrollIntoViewIfNeeded();
  await report.screenshot({path:'deliverables/锐音场-自动报告接入-窄屏.png'});
  const overflow=await report.evaluate(el=>el.scrollWidth>el.clientWidth+2);
  if(overflow) throw new Error('Report panel overflows at narrow width');
  return {analyses,downloads,files:await report.getByRole('listitem').count(),overflow,scope:'Browser API fixtures; real export bytes verified separately by backend tests'};
}
