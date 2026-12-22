# StarHub 演出平台

这是一个以“演出/艺人/AI 宣发”为核心的全栈应用，包含 Python FastAPI 后端和 React + Vite 前端。项目支持艺人热度查询、演出列表展示、AI 文案生成以及预约流程。

当前 Web 页面入口为 `starhub-web/src/pen`，小程序唯一工程入口为 `ip_actor_uniapp_x`（uni-app x）。两端页面清单来自 `deliverables/锐音场统一原型/锐音场-统一设计主稿.pen`。小程序构建与接口说明见 [uni-app x 工程说明](ip_actor_uniapp_x/README.md)。旧小程序工程已按要求清除。

## Docker Compose 部署

在项目根目录运行：

```bash
python3 deploy/bootstrap.py --generate-env
docker compose --env-file deployment.env up -d --build
```

默认网页端口为 `8080`。容器部署会设置 root 初始密码、停用仍使用默认密码的预置角色账号，后文的本地开发默认账号不适用于容器部署。环境变量、持久卷、AI／MCP、备份恢复和当前功能边界见 [部署说明](deploy/README.md)。

## 功能概览

### 1. 艺人查询
- 支持按艺人名称搜索
- 返回艺人热度、粉丝量、风险等级、标签等信息
- 可根据艺人热度给出城市推荐建议

### 2. 演出展示
- 展示演出列表（按城市筛选）
- 查看单个演出详情
- 展示演出时间、场馆、票价、状态等信息

### 3. AI 宣发内容生成
- 支持生成海报文案或短视频脚本
- 输入演出名称、艺人、城市等信息后，可生成宣传语
- 若未配置阿里云 DashScope API Key，则自动回退到本地兜底文案

### 4. 预约功能
- 用户可填写姓名和手机号预约演出
- 预约信息写入数据库

### 5. 项目决策闭环
- 支持 Web 登录并绑定默认客户空间
- 默认初始化 5 个账号，密码均为 `123456`
- 登录后根据用户组渲染对应工作台，不再由前端手动选择角色
- root 用户可在工作台内添加、删除用户并设置用户组
- 支持项目创建、项目版本留痕、三情景财务测算
- 支持盈亏平衡测算、事实核验、证据上传、假设管理、关卡与风险管理
- 支持人工推进决策、任务提交、Agent 项目问答、案例检索与报告分享

### 6. 数据库
- 主库使用 MySQL 8.0，默认库名为 `ip_actor_platform`
- 默认连接配置写在 `app/config/`，也可以通过 `DATABASE_URL` 环境变量覆盖
- 核心表包含 `tenants`、`users`、`projects`、`project_versions`、`facts`、`evidences`、`assumptions`、`gates`、`risks`、`decisions`、`tasks`、`report_shares` 等

默认账号：

| 账号 | 密码 | 用户组 | 页面角色 |
| --- | --- | --- | --- |
| `root` | `123456` | `root` | 主办方 / 用户管理 |
| `b_user` | `123456` | `B` | 主办方 |
| `brand_user` | `123456` | `Brand` | 品牌方 |
| `g_user` | `123456` | `G` | 政府 / 文旅 |
| `c_user` | `123456` | `C` | 观众端 |

---

## 环境要求

- Python：3.11.x（已验证可用）
- Node.js：18.x / 20.x / 24.x（本项目已在 Node.js 24.15.0 + npm 11.12.1 环境下验证可用）
- npm：建议使用 10.x 及以上版本

## 技术栈

- 后端：FastAPI + SQLAlchemy + MySQL 8.0
- 前端：React + Vite + Axios
- 语言：Python / JavaScript
- AI 能力：可选接入 DashScope（Qwen）文本生成接口

---

## 快速启动（Windows / PowerShell）

### 1）创建并激活 Python 虚拟环境

```powershell
cd D:\code\IP_actor_platform
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2）启动后端

```powershell
cd D:\code\IP_actor_platform
.\.venv\Scripts\Activate.ps1
$env:DATABASE_URL="mysql+pymysql://root:123456789@127.0.0.1:3306/ip_actor_platform?charset=utf8mb4"
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

如果使用 `app/config/` 中的默认连接配置，可以省略 `$env:DATABASE_URL=...`。

后端地址：

```text
http://localhost:8000
```

### 3）安装并启动前端

```powershell
cd D:\code\IP_actor_platform\starhub-web
npm install
npm run dev
```

前端地址：

```text
http://localhost:5173
```

> 若你已经使用过项目并创建了 `.venv`，直接执行 `./.venv/Scripts/Activate.ps1` 即可，无需重复创建。

---

## 项目结构

```text
IP_platform/
├─ main.py                 # 兼容入口，保留 uvicorn main:app 启动方式
├─ app/                    # FastAPI 后端应用包
│  ├─ main.py              # 应用工厂与路由注册
│  ├─ config/              # 运行配置
│  ├─ database/            # 数据库连接、会话依赖与建表脚本
│  ├─ core/                # 统一响应等核心能力
│  ├─ models/              # 按业务域拆分的 SQLAlchemy ORM 模型
│  ├─ schemas/             # 按接口域拆分的 Pydantic 入参与出参模型
│  ├─ routes/              # 按业务域拆分的 FastAPI 路由
│  ├─ services/            # 认证、财务、序列化、初始化与智能服务
│  ├─ integrations/        # 微信、LLM、对象存储和数据连接器
│  ├─ miniapp/screens/     # 小程序页面数据提供器
│  ├─ documents/           # 文档解析与可行性报告
│  ├─ datasets/            # 内置业务数据集
│  └─ infrastructure/      # 缓存等基础设施适配
├─ requirements.txt        # Python 依赖
├─ starhub-web/           # React 前端工程
│  ├─ src/
│  ├─ package.json
│  ├─ vite.config.js
│  └─ README.md
└─ README.md              # 项目说明文档
```

---

## 后端 API 说明

### 1. 艺人接口
- `GET /artists?q=周杰伦`
  - 查询艺人列表，可按名称模糊搜索
- `GET /artists/{artist_id}`
  - 获取艺人详情及城市推荐建议

### 2. 演出接口
- `GET /shows`
  - 获取演出列表，可按 `city` 参数过滤
- `GET /shows/{show_id}`
  - 获取单个演出详情
- `POST /shows/{show_id}/order`
  - 提交预约信息，参数：`name`, `phone`

### 3. AI 生成接口
- `POST /ai/generate`
  - 参数示例：

```json
{
  "type": "poster",
  "show_name": "周杰伦演唱会",
  "artist": "周杰伦",
  "city": "北京"
}
```

返回结构示例：

```json
{
  "code": 0,
  "data": {
    "result": "🎵 周杰伦演唱会 ..."
  },
  "message": "ok"
}
```

### 4. 健康检查
- `GET /ping`
  - 返回 `{"ok": true}`

### 5. 项目决策闭环接口
- `POST /auth/web-login`
  - Web 端账号密码登录，返回统一 token、当前客户空间和用户组角色
- `POST /auth/wechat-login`
  - 微信端登录入口；本地环境按 `code` 生成可测 openid，返回统一 token
- `GET /users`
  - 获取用户列表
- `POST /users`
  - 创建用户，参数：`account`, `name`, `password`, `group_code`
- `DELETE /users/{user_id}`
  - 删除用户，root 用户不可删除
- `GET /user-groups`
  - 获取可分配用户组；用户组会决定前端渲染的工作台角色
- `GET /tenants`
  - 获取可用客户空间
- `POST /tenants/switch`
  - 切换客户空间
- `GET /projects`
  - 获取当前客户空间项目列表
- `POST /projects`
  - 创建项目并生成初始版本
- `GET /projects/{project_id}`
  - 获取项目详情与当前版本
- `GET /projects/{project_id}/versions`
  - 获取项目版本列表
- `POST /finance/calculate`
  - 执行三情景财务测算，并生成新的版本快照
- `POST /finance/show-calculation`
  - 完整演出测算：分别传入 `tax_fee_rate` 和 `ticketing_fee_rate`（0–1，合计小于 1），未填扣率返回 `pending_input`
  - 场馆容量、人数、票价与全部成本项需补齐；零费用须显式填 0。`available_funds` 未知时 `funding_gap` 返回 `null`
  - 返回毛票房、税费、服务费、净票房、净利润、项目成本回报率、三情景与保本容量判断；完整输入保存于版本快照，连续重复提交相同参数复用当前版本
- `POST /projects/{project_id}/feasibility-report`
  - 传入 `version_id` 可生成指定版本报告；完整演出版本沿用其测算数据与快照，不套用默认扣率
  - 历史简版报告须显式传入扣率；Web 项目详情建议先保存完整演出测算，再生成报告
- `POST /finance/breakeven`
  - 基于项目成本与票价计算盈亏平衡人数和目标利润人数
- `GET /facts`
  - 获取事实列表，可按 `project_id` 过滤
- `POST /facts`
  - 创建项目事实，参数：`project_id`, `title`, `content`, `source`
- `POST /facts/{fact_id}/verify`
  - 核验事实，支持状态：`verified`, `rejected`, `needs_review`
- `GET /evidences`
  - 获取证据列表，可按 `project_id` 或 `fact_id` 过滤
- `POST /evidences/upload`
  - 登记证据文件，参数：`project_id`, `fact_id`, `name`, `file_url`, `evidence_type`, `source`
- `GET /assumptions`
  - 获取项目假设列表，可按 `project_id` 过滤
- `POST /assumptions`
  - 创建项目假设，参数：`project_id`, `title`, `content`, `confidence`
- `GET /gates`
  - 获取项目关卡列表，可按 `project_id` 过滤
- `POST /gates`
  - 创建项目关卡，参数：`project_id`, `name`, `status`, `required_evidence`, `owner_group`
- `GET /risks`
  - 获取项目风险列表，可按 `project_id` 过滤
- `POST /risks`
  - 创建项目风险，参数：`project_id`, `title`, `level`, `mitigation`, `status`
- `POST /decisions`
  - 提交人工决策
- `GET /tasks`
  - 获取任务列表，可按 `project_id` 过滤
- `POST /tasks`
  - 创建任务
- `POST /tasks/{task_id}/submit`
  - 提交任务结果，可关联 `evidence_ids`
- `POST /agent/chat`
  - 基于项目、关卡和风险返回下一步建议
- `GET /cases/search`
  - 检索项目案例，可按名称、艺人、城市或场馆关键字过滤
- `POST /reports/{project_id}/share`
  - 创建项目报告分享链接，可指定 `version_id` 和有效天数

---

## 使用方法

### 方式一：本地开发环境启动

#### 1）安装后端依赖

```bash
cd IP_platform
pip install -r requirements.txt
```

#### 2）启动 FastAPI 后端

```bash
cd IP_platform
export DATABASE_URL='mysql+pymysql://root:123456789@127.0.0.1:3306/ip_actor_platform?charset=utf8mb4'
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

如果使用 `app/config/` 中的默认连接配置，可以省略 `export DATABASE_URL=...`。

后端默认地址：

```text
http://localhost:8000
```

#### 3）安装并启动前端

```bash
cd IP_platform/starhub-web
npm install
npm run dev
```

前端默认地址：

```text
http://localhost:5173
```

#### 4）访问页面
- 打开浏览器访问前端地址
- 进入页面后可浏览演出、查询艺人、生成 AI 文案并预约演出

---

### 方式二：直接运行后端（适合调试接口）

如果只需要接口调试，可以直接运行：

```bash
cd IP_platform
python main.py
```

注意：本项目是 FastAPI 应用，推荐使用 `uvicorn` 方式启动，启动效果更稳定。

---

## AI 功能说明

AI 文案生成优先调用本地 `llama_server`，然后再尝试 DashScope，最后使用本地兜底文案。

### 1）本地 llama_server

默认配置写在 `app/config/`：

```python
LLAMA_SERVER_URL = 'http://127.0.0.1:8080/v1/chat/completions'
LLAMA_SERVER_MODEL = 'local-model'
LLAMA_SERVER_TIMEOUT_SECONDS = 300
LLAMA_SERVER_MAX_TOKENS = 800
```

如果你的本地服务端口或模型名不同，可以用环境变量覆盖：

```bash
export LLAMA_SERVER_URL='http://127.0.0.1:8080/v1/chat/completions'
export LLAMA_SERVER_MODEL='qwen-local'
export LLAMA_SERVER_TIMEOUT_SECONDS='300'
export LLAMA_SERVER_MAX_TOKENS='800'
```

接口按 llama.cpp server 的 OpenAI-compatible `/v1/chat/completions` 格式调用。

如果暂时不想调用本地大模型，可以显式关闭：

```bash
export LLAMA_SERVER_URL=''
```

### 2）DashScope 兜底

如果本地 `llama_server` 不可用，且配置了 DashScope Key，会继续调用 DashScope：

```bash
export DASHSCOPE_API_KEY=your_key
```

或者：

```bash
export DASHSCOPE_API_TOKEN=your_token
```

如果两类大模型都不可用，则会自动使用本地兜底文案，保证前端可正常使用。

---

## 业务场景

该项目适合以下场景：
- 演出平台的前端工作台
- 艺人数据展示与热度分析
- 一站式 AI 宣发内容生成
- 预约和报名测试流程

---

## 注意事项

1. 前端默认请求地址为 `http://127.0.0.1:8000`，通过 `VITE_API_BASE_URL` 配置部署地址；报告下载同样沿用此配置。
2. MySQL 首次启动时会自动创建业务表和默认客户空间；后端不再创建或依赖本地 SQLite 数据库文件。
3. 生产部署前需补充权限、审计、监控与数据治理能力。

---

## 贡献与扩展建议

可以继续扩展：
- 增加用户登录与权限管理
- 引入真实演出票务系统
- 接入真实的艺人库与演出库
- 提升 AI 文案质量，支持更多宣传场景
- 增加订单详情、支付、退款等流程
