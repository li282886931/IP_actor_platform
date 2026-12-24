# Docker Compose 部署

本套文件部署网页、FastAPI、MySQL 和 Redis。网页通过同域 `/api` 请求后端，Nginx 对 AI SSE 关闭缓冲，并使用 450 秒代理超时。小程序源码不参与网页镜像构建。

## 启动

需要 Docker Engine 24+、Docker Compose 2.24+ 和 Python 3。macOS 可使用 Docker Desktop；Linux 建议使用仍在维护的 Ubuntu、Debian 或 Rocky Linux。现有 CentOS 7 已停止维护，不作为已验证的部署系统。

在项目根目录执行：

```bash
python3 deploy/bootstrap.py --generate-env
docker compose --env-file deployment.env up -d --build
```

第一条命令生成权限为 `0600` 的 `deployment.env`，六个秘密值独立随机生成，已有文件不会覆盖。不要提交该文件。数据库连接 URL 由启动脚本构造并转义密码，数据库账号为独立的 `ip_actor` 用户。

默认网页地址为 `http://服务器地址:8080`；本机为 `http://127.0.0.1:8080`。root 初始密码读取本地 `deployment.env` 的 `INITIAL_ROOT_PASSWORD`：

```bash
rg '^INITIAL_ROOT_PASSWORD=' deployment.env
docker compose --env-file deployment.env ps
```

若宿主机已有模型服务占用 `8080`，先在 `deployment.env` 修改 `WEB_PORT` 为空闲端口；容器之间仍使用各自内部端口。

root 页面仅创建角色账号。首次启动将仍使用原默认密码的 root 改为该初始密码；仍使用原默认密码的六类预置角色账号会停用并随机化密码，随后由 root 创建正式账号。已有非默认密码、角色账号状态和 root 密码保留；修改 `INITIAL_ROOT_PASSWORD` 不会覆盖已有 root 密码。

## 文件与服务

| 文件 | 作用 |
|---|---|
| `docker-compose.yml` | 四个服务、健康依赖、持久卷、日志轮转 |
| `Dockerfile.backend` | Python 3.11，非 root 进程，包含 OCR 依赖与模型 |
| `Dockerfile.web` | Node 22 构建、Nginx 1.28 服务 |
| `deploy/nginx.conf` | `/api` 代理、SPA 路由和 SSE |
| `deploy/bootstrap.py` | 生成秘密配置、构造连接 URL、初始化账号 |
| `deployment.env.example` | 非敏感配置模板 |
| `deployment.connectors.env.example` | 外部连接器凭据模板 |
| `.dockerignore` | 排除本地密钥、缓存、文档、依赖和构建产物 |

| 服务 | 默认宿主机端口 | 持久卷 |
|---|---|---|
| web | `8080` | 镜像内静态文件 |
| backend | 不发布 | `reports_data` → `/app/storage` |
| mysql | 不发布 | `mysql_data` |
| redis | 不发布 | `redis_data`，开启 AOF、启用密码 |

Compose 项目名默认为 `ip-actor-platform`，持久卷名带项目名前缀。可通过 `-p` 部署另一套隔离环境，同时修改网页端口。不要将旧版 MySQL 数据目录直接挂载到新版本容器。

MySQL 默认 8.0，与项目现有数据库版本保持一致，使用 utf8mb4；升级数据库大版本需要另行验证。镜像拉取受 Docker Hub 网络和访问权限影响，有镜像代理时可设置 `PYTHON_IMAGE`、`NODE_IMAGE`、`NGINX_IMAGE`、`MYSQL_IMAGE`、`REDIS_IMAGE`，无需修改 Dockerfile。

后端系统依赖默认从阿里云 Debian 镜像下载，可通过 `DEBIAN_MIRROR` 覆盖镜像站根地址（如 `https://mirrors.tuna.tsinghua.edu.cn`）。APT 下载设置 30 秒超时、2 次重试，Python 和 Node 依赖分别沿用 `PIP_INDEX_URL`、`NPM_REGISTRY`。

网页镜像构建前会将锁文件中的 `bnpm.byted.org` 和 `registry.npmjs.org` 下载地址切换至 `NPM_REGISTRY`，保留版本、完整性校验及其他来源地址，避免公网服务器尝试访问内网包源。仓库原锁文件不改写。

## 公开资料定期采集

`public-collection-worker` 单实例运行，等待后端完成 MySQL 初始化。已配置的百度搜索可按项目城市、场馆和演出日期定期查找 `gov.cn` 公告，为演唱会分析提供待核验来源。未找到公告不能排除临时安排；候选公告也不能直接判断冲突。

艺人库须先配置可追溯的兜底名单。在挂载存储中放置榜单 JSON，设置 `ARTIST_RANKING_SNAPSHOT` 为容器内路径，并将 `ARTIST_PUBLIC_SEARCH_CREDENTIAL_REF` 设置为已有百度凭据引用名。

可在采集 worker 配置 `ARTIST_CHART_SEED`（保留的基准名单）、`ARTIST_CHART_IDENTITIES`（平台 ID 到名称、Wikidata 标识和分类的映射）和 `ARTIST_CHART_CACHE`（可写挂载内的生成文件）。同时启用三项后，worker 每七天重读 Kworb 的公开 Spotify 月听众榜并重算动态席位，周期由 `ARTIST_CHART_REFRESH_DAYS` 设置。榜单页面不完整、分类席位不足或身份冲突时保留最近成功导入的名单，资料搜索仍继续。榜外或身份库未确认的条目不自动入库；身份库需定期扩充。搜索来源以 `last_seen_at` 记录最近一次重新查到该链接的时间，正文不变时保留原采集时间。

- 顶层字段：`as_of`（YYYY-MM-DD）、`sources`、`entries`。来源按 `solo`、`band`、`group` 提供 `url`（HTTPS）和 `methodology`（覆盖范围与排名口径）。
- 原需求的采集目标为个人艺人 1000 位、乐队 500 支、组合 200 个。实际名单可分批接入；只采集有出处的对象，不为补齐目标录入空条目。
- 每条入榜记录提供 `key`（稳定唯一 ID）、`kind`、`name` 和连续的 `rank`；现有艺人重名须显式指定 `artist_id`。三类上限分别为 1000、500、200。只导入来源能支持的名次；下一份快照应包含仍需保留的全部榜单成员。
- 混用公开歌曲榜、奖项或演出阵容时，每个条目可加 `evidence`，用 `url`、`methodology`、`period` 和 `signal` 记录该条目的出处、口径、时段和入选依据。此时 `rank` 只表示分类采集顺位；原榜没有名次的来源不得补造名次。艺人库的定时任务读取配置的快照，不自动发现新榜单。
- 默认每天最多执行 30 次艺人搜索，参考刷新间隔 60 天。首轮 1700 个对象至少需 57 天，搜索失败或额度不足会延长时间；其他项目采集也可能消耗同一凭据额度。
- 正文仅使用公开来源摘要，按艺人及原始链接去重，保留每人最近最多 50 条来源。保留发布日期、采集时间和待核验状态；资料不足不会自动填写粉丝、销量或风险评分。

## AI、网页读取与微信

编辑 `deployment.env`：

```dotenv
LLM_PROVIDER=siliconflow
SILICONFLOW_BASE_URL=https://api.siliconflow.cn/v1
SILICONFLOW_MODEL=Qwen/Qwen3.5-35B-A3B
SILICONFLOW_MAX_TOKENS=8192
SILICONFLOW_THINKING_BUDGET=2048
SILICONFLOW_API_KEY=实际硅基流动API密钥
LLAMA_SERVER_TIMEOUT_SECONDS=300
LLAMA_SERVER_MAX_TOKENS=800
ANALYSIS_ALLOWED_ORIGINS=https://实际MCP服务,https://实际API服务
WECHAT_MINIAPP_APPID=实际小程序AppID
WECHAT_MINIAPP_SECRET=实际小程序Secret
```

Docker 默认使用硅基流动；模型名称须与账号可用模型列表一致，示例模型并不代表已验证账号权限。`SILICONFLOW_BASE_URL` 支持以 `/v1` 结尾的基础地址或完整 `/v1/chat/completions` 地址，要求 HTTPS。硅基流动密钥填写在 `deployment.env` 或运行 Compose 的环境变量中，仅注入后端，不放入 Web 构建参数或仓库。

同步与流式调用均使用 Bearer 认证、顶层 `enable_thinking=true`、300秒超时。硅基流动采用服务端默认采样，不继承本地模型的 temperature、top_p 和 frequency_penalty。硅基流动以 `SILICONFLOW_MAX_TOKENS` 设置输出上限，默认8192 token，供思考及完整宣发方案共同使用；`SILICONFLOW_THINKING_BUDGET` 默认2048，限制内部思考占用，仍保持思考开启。本地模式仍以 `LLAMA_SERVER_MAX_TOKENS` 设置，默认800。允许模型内部思考，提示词不再使用 `/no_think`。正式结果清洗推理标签，内部推理不向前端发送。配置不完整返回503；云端调用失败返回502或SSE `error`，不保存兜底文案，不自动切换其他付费服务。切换云模型、思考模式或输出预算会隔离生成缓存。

云端正文须使用正式方案的 Markdown 标题；标题前的分析不展示、不保存，没有正式标题则返回生成失败。提示词要求缺失信息标注“待确认”，未核验的演出权益、声学技术和票务状态不得写成事实。输出约束版本也参与缓存隔离。提示词与过滤不能替代人工核验，实际发布前仍须核验方案中的事实及素材授权。

直接启动 Python 也默认使用硅基流动；需要本地模型时显式配置：

```dotenv
LLM_PROVIDER=llama-server
LLAMA_SERVER_URL=http://host.docker.internal:8080/v1/chat/completions
LLAMA_SERVER_MODEL=qwen-local
LLAMA_SERVER_TIMEOUT_SECONDS=300
LLAMA_SERVER_MAX_TOKENS=800
ANALYSIS_ALLOWED_ORIGINS=https://实际MCP服务,https://实际API服务
WECHAT_MINIAPP_APPID=实际小程序AppID
WECHAT_MINIAPP_SECRET=实际小程序Secret
```

`host.docker.internal` 指向宿主机；容器中的 `127.0.0.1` 只指向该容器。宿主机模型服务必须监听容器能到达的地址，例如 `0.0.0.0:8080`；不必公开模型端口到公网。其他服务器上的模型使用真实服务地址。

本地模式下 Docker 的 `LLAMA_SERVER_URL` 默认为空，防止误访问容器自身的8080端口，仅本地模式保留已有回退行为。此套文件不附带 GPU、模型权重或模型服务。Nginx 超时覆盖读取与综合研判。

需要外部凭据时复制 `deployment.connectors.env.example` 为 `deployment.connectors.env`，填写当前数据源实际使用的 `DATA_CONNECTOR_SECRET_<REF>` 或已有云模型密钥，并设权限 `0600`，同时在 `deployment.env` 设置 `CONNECTOR_ENV_FILE=./deployment.connectors.env`。默认空示例文件仅注入后端且可直接启动。修改环境配置后执行：

```bash
docker compose --env-file deployment.env up -d --build backend
```

真实密钥不得写入数据库、前端配置或接口请求。`DataSource.credential_ref`
只保存环境变量引用名，例如 `AMAP_PROD` 对应
`DATA_CONNECTOR_SECRET_AMAP_PROD`；接口只返回引用名与
`configured`/`missing` 状态，不回显密钥。配置后必须重新创建 backend
容器，再在当前空间注册连接器、执行连接测试并由管理员启用。

实时来源还需配置空间、项目、角色、只读工具和 endpoint，并配置项目职责授权。环境变量不会自动创建来源记录或代表第三方已接通。`contract_required`、`adapter_required` 和 `runner_required` 目录项不会因为填写任意密钥而变为可测试或可启用。

Harness 语音可在连接器配置文件中显式设置 `HARNESS_AUDIO_PROVIDER=siliconflow`，
复用后端已有的 `SILICONFLOW_API_KEY`，默认直接读取音频的模型为
`Qwen/Qwen3-Omni-30B-A3B-Instruct`。`HARNESS_AUDIO_MODEL` 和
`HARNESS_AUDIO_API_KEY` 可分别覆盖音频模型和该服务的凭据。问答文字仍由
`SILICONFLOW_MODEL` 等原有配置决定。已有 DashScope 用户可选择
`dashscope`，需要纯语音转写时可选择 `asr`；两者都须显式设置才能覆盖示例文件中的选择。
未设置供应商时，有旧版音频密钥或 DashScope 密钥则使用 DashScope，否则使用硅基流动直读。
硅基流动接收 MP3 和 WAV；WebM、OGG、M4A 由后端用 FFmpeg 转为 MP3。
Docker 后端镜像包含 FFmpeg；直接启动 Python 时需在后端机器的 PATH 中安装 FFmpeg。

## 和风天气

在 `deployment.connectors.env` 配置 `DATA_CONNECTOR_SECRET_QWEATHER_PROD` 和
`QWEATHER_API_HOST`（和风控制台设置中的专属域名，如 `账号域名.yun.qweatherapi.com`）。
该文件权限保持 `0600`，仅注入后端；修改后重新创建后端容器。连接器使用
`X-QW-Api-Key` 请求头调用 `/v7/weather/3d`，密钥不进入 URL、数据库或前端。
旧的 `devapi.qweather.com` 公共域名不再使用；缺少或无效 Host 时停止发送请求。
数据源凭据引用使用 `QWEATHER_PROD`，每日预报查询需传入城市 location 编号。
天气预警及长期演出日期预测不属于此三日预报接口；预报保留来源与更新时间，供人工核验。
`BACKEND_IMAGE` 可单独指定后端镜像，网页继续沿用 `IMAGE_TAG`。
全量源码重新构建发布时，应清空该覆盖值或更新为新构建的后端镜像。

## 问卷配置与上线边界

问卷管理、统计和脱敏导出仅供所属空间的主办方所有者访问；公开填写无需平台账号，也不会创建账号。`phone_mode=self` 为自填手机号，不验证号码归属，答卷标记 `phone_verified=false`，只能按所填号码累计限次，不能提供短信模式同等的防冒用保证。`phone_mode=sms` 必须短信验证；独立短信配置缺失时禁止发布短信问卷，发送接口返回 503 且不请求供应商。自填模式不需要 SMS 凭据，但仍需要安全的签名密钥。

以下变量在 `deployment.env.example` 中提供默认值，仅注入 backend，不进入网页构建参数：

| 变量 | 默认值与用途 |
|---|---|
| `SURVEY_SECRET_KEY` | 空值；代码回退至已有安全 `SECRET_KEY`。显式设置时使用至少 32 字符的随机密钥 |
| `SURVEY_PUBLIC_BASE_URL` | 空值；前端以当前网页 origin 加 `public_path` 构造链接。正式分享应设置实际 HTTPS 公网 origin |
| `SURVEY_SMS_SIGN_NAME`、`SURVEY_SMS_TEMPLATE_CODE` | 空值；填写已获批的阿里云短信签名、验证码模板，模板参数为 `code` |
| `SURVEY_SMS_ACCESS_KEY_ID`、`SURVEY_SMS_ACCESS_KEY_SECRET` | 空值；独立且已授权的短信 AK/SK，不复用 OSS、模型或其他服务凭据 |
| `SURVEY_SMS_REGION` | `cn-hangzhou` |
| `SURVEY_SMS_TIMEOUT_SECONDS` | `10` 秒；供应商调用不自动重试 |
| `SURVEY_SMS_PHONE_HOURLY_LIMIT` | `5`；同一手机号每小时发送上限 |
| `SURVEY_SMS_IP_HOURLY_LIMIT` | `30`；同一来源 IP 每小时发送上限 |
| `SURVEY_SMS_SURVEY_HOURLY_LIMIT` | `500`；同一问卷每小时发送上限 |
| `SURVEY_SMS_GLOBAL_HOURLY_LIMIT` | `1000`；当前 Redis 前缀范围内每小时发送总上限 |
| `SURVEY_REDIS_PREFIX` | `survey`；共享 Redis 的独立部署应设置不同前缀 |

四项 SMS 凭据必须全部有效才视为本地配置完整，配置检查不会联系供应商，也不代表实际发送权限已核验。真实凭据只填写在后端部署环境中并保持文件权限 `0600`；修改后重新创建 backend 容器。手机号、来源 IP、问卷和全局发送预算在 Redis 原子预占，供应商发送失败仍计入预算，同一手机号另有 60 秒发送间隔。反向代理后的来源 IP 识别和限流效果须在实际网关链路核验。

手机号在业务表中仅保存按问卷作用域计算的 HMAC-SHA256 摘要和掩码（如 `138****8000`），统计和导出不返回原始号码；短信发送时号码仍会传给授权供应商。身份凭据有效期为 3600 秒，前端仅在内存保存；修改手机号须清空身份并重新识别或验证。成功回执凭据有效期为 7 天，只用于确认已知提交，不返回答卷正文。问卷身份和回执签名区分用途与问卷，不能跨问卷使用。

首次发布后 `phone_mode` 和 `phone_limit` 固定，后续题目版本共享同一问卷的手机号累计次数；无效化答卷不退还次数，复制为新草稿则使用新的问卷次数范围。发布配置保存不可变版本快照，编辑草稿不改变已发布版本。签名密钥须长期稳定：轮换 `SURVEY_SECRET_KEY`（或空值回退时的 `SECRET_KEY`）不仅令身份和回执失效，还会改变手机号摘要，影响已有参与者匹配与累计限次，须单独制定迁移方案。

`app/database/schema.sql` 在既有表之后同步六张问卷表及其外键、唯一约束和索引：`surveys`、`survey_versions`、`survey_participants`、`survey_submissions`、`survey_answers`、`survey_audits`。其字段默认值与时间由 ORM 写入，SQL 快照不额外添加服务端默认值；这不是可直接重放到已有业务库的增量迁移脚本。

本次集成的针对性测试覆盖环境模板、Compose 默认值与覆盖值、密钥回退、仅后端注入、模型 DDL 一致性和路由结构合同。真实短信发送、供应商模板及授权、HTTPS 公网域名与证书、实际网关限流、MySQL 并发事务验证和生产发布仍待执行；单元测试和 Compose 配置渲染不替代这些验收。本次不执行部署或真实短信 API。

## 报告和阿里 OSS 的当前边界

默认沿用应用已有报告下载路径，报告文件写入持久卷。内部配置值 `OSS_PROVIDER` 保持现有本地模式，以保证生成报告后经 `/api/reports/files/...` 下载可用。

如需接入阿里 OSS，设置 `OSS_PROVIDER=aliyun-oss`，并填写 `ALIYUN_OSS_ENDPOINT`、`ALIYUN_OSS_BUCKET`、`ALIYUN_OSS_ACCESS_KEY_ID`、`ALIYUN_OSS_ACCESS_KEY_SECRET`。浏览器直传会使用后端生成的 PUT 签名 URL；后端生成的可行性报告会直接写入 OSS。若配置 `ALIYUN_OSS_PUBLIC_BASE_URL`，报告下载地址使用该公开域名，否则返回 `oss://bucket/key` 供后端或内部系统处理。

已有 ossutil 凭据时，可使用 `deploy/configure_aliyun_oss.py --env deployment.env --oss-config /实际路径/.ossutilconfig --bucket 实际桶名` 配置。工具兼容 `[Credentials]` 与 ossutil v2 `[default]`，将凭据注入后端环境变量，强制 HTTPS Endpoint，备份后原子更新部署文件；原文件及备份权限为 0600，日志不输出密钥。宿主机 `/root/.ossutilconfig` 不会自动出现在非 root 后端容器中；直接注入环境变量后无需把 root 的配置文件挂载给应用。

宣发图片另需固定文生图服务的 `IMAGE_GENERATION_AUTHORIZATION`，值为该服务接受的完整 Authorization 请求头。硅基流动文本模型密钥不适用于此服务。只填入后端部署配置，修改后重新创建后端容器；未取得服务方有效授权前，文生图接口仍不可用。图片展示使用 HTTPS CDN 或 3600 秒私有桶签名地址，数据库保留对象信息，链接过期时重新获取。

缺失或格式无效的授权返回 503，且不发起出图请求；上游拒绝授权返回 502，网络或 TLS 失败返回对应的 502 提示，连接/生成超时返回 504。不要把配置缺失当作暂时失败反复重试。服务器还必须能够访问此服务：2026-11-16 实测域名解析到 `10.8.x.x` 与 `fdbd:...` 内网地址，当前部署服务器无法连接。应由服务方提供授权的访问路由或代理；只填写密钥无法解决网络不可达。不得使用文本模型密钥、OSS AK/SK 或开发工具会话替代文生图授权。

如需接入外部 MinIO 或 S3 兼容服务，设置 `OSS_PROVIDER=minio`，并填写 `MINIO_ENDPOINT`、`MINIO_BUCKET`、`MINIO_SECURE`、`MINIO_ACCESS_KEY`、`MINIO_SECRET_KEY`。当前 Compose 不内置对象存储服务，需要使用已有对象存储地址或单独部署。

## 维护与数据迁移

```bash
docker compose --env-file deployment.env logs --tail=100 backend web
docker compose --env-file deployment.env up -d --build
docker compose --env-file deployment.env down
```

`down` 只停止和删除容器／网络，保留持久卷。不要对需要保留数据的环境执行 `down -v`。数据库初始凭据只在空卷初始化时生效；已有卷改环境变量不会自动修改服务内密码，需先完成数据库用户密码变更。

应用当前启动会创建缺失表、补充既有列并更新既有参考资料；不是独立版本化迁移系统。启动脚本默认按 CPU 数设置 worker，数据库初始化通过跨进程文件锁串行执行。恢复或升级现有业务库前先备份，并核对当前初始化逻辑对参考资料的更新行为。当前旧版业务接口尚未完成统一权限治理，生产公网访问前需完成权限收敛；本套容器配置不代表应用已通过安全验收。

备份数据库与本地报告：

```bash
set -o pipefail
umask 077
mkdir -p backups
docker compose --env-file deployment.env exec -T mysql sh -c \
  'MYSQL_PWD="$MYSQL_PASSWORD" mysqldump --user="$MYSQL_USER" --single-transaction --no-tablespaces --routines --events --triggers "$MYSQL_DATABASE"' \
  | gzip > backups/database.sql.gz
docker compose --env-file deployment.env exec -T backend \
  tar -C /app/storage -czf - . > backups/reports.tar.gz
```

恢复到目标环境的空数据库和报告卷：

```bash
gzip -dc backups/database.sql.gz | docker compose --env-file deployment.env exec -T mysql sh -c \
  'MYSQL_PWD="$MYSQL_PASSWORD" mysql --user="$MYSQL_USER" "$MYSQL_DATABASE"'
docker compose --env-file deployment.env exec -T backend \
  tar -C /app/storage -xzf - < backups/reports.tar.gz
```

恢复期间停止业务流量，完成数据库与文件一致性检查后重启后端。若导入后覆盖了 root 或默认角色账号，后端启动会再次处理仍使用原默认密码的账号。已有独立数据库迁移使用逻辑导出／导入，不直接复制不同版本的数据卷。若启用阿里 OSS，对象文件应通过 OSS 工具或存储侧快照备份；Redis 不作为业务数据唯一来源。

### Harness 问答

Web 工作台的「数据助手」与小程序全屏问答共用 `POST /agent/harness`。端点验证账号、空间和项目权限；附件使用本地只读 MCP 工具，支持有文本层的 PDF、DOCX、XLSX、CSV、TXT、Markdown，各限 6 MB。扫描 PDF 须先做 OCR。音频支持 WAV、MP3、M4A、WebM、OGG；文件处理不新增项目记录。模型给出的候选字段需勾选后填入本机草稿，由用户另行保存或计算。

- 在服务器受控的 `deployment.connectors.env` 配置 `HARNESS_AUDIO_API_KEY`（或已有 `DASHSCOPE_API_KEY`）和 `HARNESS_AUDIO_MODEL=qwen3-omni-flash`，启用直读音频。没有直读凭据时，可使用既有硅基流动的语音转写服务，再由文本模型研判；页面会标为「语音转写」。密钥不进入代码或客户端。
- 需要读取外部业务数据时，通过数据接入管理登记项目级 `agent_api` 数据源：HTTPS 端点、明确的项目和角色授权、`read_only: true`、服务原点列入 `ANALYSIS_ALLOWED_ORIGINS`；认证通过凭据引用提供。问答不会把用户输入的地址作为工具地址，也不会使用网页 MCP 替代业务 API。
- 发布前应使用真实授权项目、非敏感录音、测试附件和获授权的 Agent API，确认模型返回 `voice_mode=multimodal`、Agent API 读取成功，两端能回填且未自动改写数据库；另需验证微信真机录音及附件授权。隔离环境的测试服务通过不代表生产服务已联通。

## HTTPS

默认提供 HTTP，可放在现有 HTTPS 网关之后。外层网关同样应关闭 `/api` SSE 缓冲并设置至少 450 秒超时。`WEB_BIND_IP=127.0.0.1` 可限制为本机网关访问；若需要直接从外部访问，使用对应网卡地址并配置防火墙。此套文件不自动申请域名证书或修改服务器防火墙。

验证状态见同目录 [部署验收记录](verification.md)。
