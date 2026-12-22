import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const plugins=process.env.HBUILDERX_PLUGINS || '/Applications/HBuilderX.app/Contents/HBuilderX/plugins'
const platform=process.argv[2]
if(!['mp-weixin','h5'].includes(platform))throw new Error('请选择 mp-weixin 或 h5')
const compiler=process.env.UNI_COMPILER_DIR || resolve(plugins,'uniapp-cli-vite'), bin=resolve(compiler,'node_modules/@dcloudio/vite-plugin-uni/bin/uni.js')
if(!existsSync(bin))throw new Error('请安装 HBuilderX 的 uni-app x 编译器，并设置 HBUILDERX_PLUGINS')
const output=process.env.UNI_OUTPUT_DIR || resolve('/tmp/ruiyin-uniapp-build',platform)
const node=process.env.HBUILDERX_NODE || resolve(plugins,'node/node')
const result=spawnSync(node,[bin,'build','-p',platform,'--config',resolve(compiler,'vite.config.js')],{
  cwd:compiler,encoding:'utf8',env:{...process.env,UNI_PROJECT_TYPE:'hbuilder',UNI_APP_X:'true',UNI_INPUT_DIR:root,UNI_OUTPUT_DIR:output,UNI_HBUILDERX_PLUGINS:plugins}})
process.stdout.write(result.stdout || '');process.stderr.write(result.stderr || '')
const marker=platform==='mp-weixin'?'app.json':'index.html'
if(result.status!==0 || /Error:|编译失败|error during build|Build failed/i.test((result.stdout||'')+(result.stderr||'')) || !existsSync(resolve(output,marker)) || !/DONE\s+Build complete/.test(result.stdout||''))process.exit(1)
if(platform==='mp-weixin' && JSON.parse(readFileSync(resolve(output,'app.json'),'utf8')).pages.length!==JSON.parse(readFileSync(resolve(root,'pages.json'),'utf8')).pages.length)throw new Error('小程序页面覆盖检查失败')
process.stdout.write('Compiled output: '+output+'\n')
