# 锐音场 uni-app x

小程序唯一工程入口为本目录。页面源是 `.uvue`，启动源为 `main.uts`，使用官方 HBuilderX uni-app x 编译器，注册 160 个 pen 页面及 1 个独立全屏问答页。旧小程序工程已清除。

点击任意页面的「数据助手」进入 `pages/chat/index`。此页面采用自定义导航，铺满屏幕，中间独立滚动对话，底部固定输入。问答与输入草稿按账号、客户空间及项目隔离保存；请求失败保留输入并提供重试。返回会回到原工作页。

唯一原型是 `deliverables/锐音场统一原型/锐音场-统一设计主稿.pen`。原型主稿由设计端单独交付；仓库包含生成后的页面清单和路由，可直接测试和构建。需要重新同步时，将主稿放到上述路径，在仓库根目录运行 `.venv/bin/python tools/sync_pen_pages.py`，不会修改原型文件。

在本目录运行：

生产 H5 入口为 `/h5/`，采用 hash 路由。发布时将 H5 构建目录的内容（含 assets、static）完整复制到 `starhub-web/public/h5/`，Web 构建会保留此目录。手机访问站点业务页面时由 Nginx 临时跳转到 H5；公开问卷和 API 保留各自入口。

```sh
npm install
npm test
npx vitest run
npm run build:weapp
npm run build:h5
```

默认编译器位于 macOS 的 HBuilderX 插件目录。设置 `UNI_COMPILER_DIR` 可使用可写工作区中的 `uniapp-cli-vite` 副本，设置 `HBUILDERX_PLUGINS`、`HBUILDERX_NODE` 可指定安装目录与其内置 Node。编译器会写缓存，安装目录不可写时应使用工作区副本。编译输出默认 `/tmp/ruiyin-uniapp-build/mp-weixin` 和 `/tmp/ruiyin-uniapp-build/h5`；使用 `UNI_OUTPUT_DIR` 可覆盖。

将 `mp-weixin` 输出目录导入开发者工具。真实 AppID 已保留；接口固定为 `https://ruiyinchang.com/api`。编译成功不代表已经上传、审核或发布。手机号授权须以账号对应平台权限及真机验证为准。

登录、客户空间、项目意向、场馆回填、真实参数测算、报告生成下载、账号创建、数据助手与角色协作已连接现有接口。高级页面仍包含共享记录面板；逐页业务细节与原型视觉验收需查看交付记录。未取得授权或没有记录时保留明确状态，不能将原型数字作为真实数据。

角色协作的修改、发送、接收、提交、回复、确认和验收入口按后端返回的 `actions` 显示。操作携带事项版本与幂等请求编号，失败时保留处理意见；只有后端写入成功才关闭确认区。小程序项目写入请求必须携带有效会话。

2026-12-23 联调及开发版构建记录位于 `deliverables/锐音场-小程序联调上传-20261223`（仓库根目录）。其中逐页接口记录区分已联通、本地表单及项目选择；其他角色的空列表反映当前授权状态。
