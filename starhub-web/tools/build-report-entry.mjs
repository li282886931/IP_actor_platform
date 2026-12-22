import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { writeFile } from 'node:fs/promises'
const target=process.argv[2]
if(!target)throw new Error('Provide an output directory for the existing-release report entry')
const outDir=resolve(target)
await build({configFile:false,plugins:[react()],define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('/api'),'process.env.NODE_ENV':JSON.stringify('production')},
  build:{outDir,emptyOutDir:true,minify:'esbuild',lib:{entry:resolve('src/reportEntry.jsx'),formats:['es'],fileName:()=> 'report-entry.js'}}})
await writeFile(resolve(outDir,'loader.js'),`let loading=false;
function check(){
  if(loading||!/^\\/projects\\/\\d+\\/?$/.test(location.pathname)||!document.querySelector('.project-detail-page .page-lead')||document.querySelector('.report-suite'))return;
  loading=true;
  const style=document.createElement('link');style.rel='stylesheet';style.href='/report-entry/style.css';document.head.append(style);
  import('/report-entry/report-entry.js').then(m=>m.attachReports()).catch(()=>{loading=false;style.remove();});
}
new MutationObserver(check).observe(document.getElementById('root')||document.body,{childList:true,subtree:true});
window.addEventListener('popstate',check);check();
`)
