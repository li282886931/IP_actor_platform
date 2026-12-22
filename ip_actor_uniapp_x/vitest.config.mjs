import {defineConfig} from 'vitest/config'
import vue from '@vitejs/plugin-vue'
export default defineConfig({resolve:{alias:{'@dcloudio/uni-app':new URL('./tests/uni-lifecycle.js',import.meta.url).pathname}},plugins:[{
  name:'uts-test-typescript',enforce:'pre',transform(code,id){if(id.endsWith('.uvue'))return code.replace(/lang="uts"/g,'lang="ts"')}
},vue({include:/\.uvue$/,template:{compilerOptions:{isCustomElement:tag=>['view','text','image','checkbox','scroll-view'].includes(tag)}}})],
test:{environment:'jsdom',include:['tests/*.spec.js'],poolOptions:{threads:{singleThread:true}}}})
