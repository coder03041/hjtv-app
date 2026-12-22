# hjtv-app 上游 v2.1.0 合并与定制移植清单

更新时间：2026-12-21

## 1. 当前合并结果

- 本地仓库：`D:\Workspace\ExternalProjects\hjtv-app`
- 当前分支：`hgd/hjtv-app`
- 当前合并提交：`142bbdfe10b9f40ea50dba78f376b4a0ac2d8d21`
- 第一父提交（合并前本地）：`07af20f07fb236a4e06214eba8766b9e2f82905a`
- 第二父提交（上游 master）：`51faf98863adbcdfce8058bd8cf01cc772f4f53f`
- 上游版本：tag `v2.1.0`
- 共同祖先：`4c38a988cf15864603b322baa1cf23be2e4f1bad`
- 合并前备份分支：`backup/before-upstream-merge-20261221`

本次采用“以上游新 scaffold 架构为基线，再逐项移植 hjtv 定制”的策略。合并提交保留了双父历史，但当前 Git 代码树与 `upstream/master` 完全一致；旧分支代码仍可从 `07af20f0` 或备份分支取回。

当前提交尚未 push 到 `origin/coder_pro/hjtv-app`。

## 2. 已完成验证

- `bun install --frozen-lockfile`：成功。
- 全量内置插件构建：成功，包含 TrumanMap 节点与工具。
- 后端开发服务：成功启动在 `http://127.0.0.1:3000`。
- 前端开发服务：成功启动在 `http://127.0.0.1:5173/`。
- 前端首页：HTTP 200。
- 模型接口 `/api/ai/models`：可读取本地 `aihf` 供应商及 5 个已验证模型：
  - `GLM-5.3`
  - `Qwen3.8-max`
  - `Kimi-K3`
  - `MiniMax-M4`
  - `qwen-plus`
- 插件接口：
  - `trumanMap` 节点 `v0.16.47`，无 `loadError`。
  - `trumanMap` 工具 `v0.4.1`，启用且无 `loadError`。

模型 API Key 只保存在本地未跟踪的 `data/` 配置中，未写入 Git，也不应提交到仓库。

## 3. 旧分支定制规模

相对共同祖先 `4c38a988`，旧本地提交 `07af20f0` 包含：

- 338 个修改文件；
- 187 个新增文件；
- 10 个删除文件；
- 1 个重命名；
- 合计 536 个文件变更。

主要分布：

| 数量 | 模块 |
|---:|---|
| 150 | `apps/server/src` |
| 78 | `apps/web/src` |
| 31 | `packages/nodes/trumanMap` |
| 23 | `packages/i18n/src` |
| 22 | `packages/nodeScaffold/i18n` |
| 21 | `packages/multiTenant/adminWeb` |
| 17 | `apps/mobile/native` |
| 10 | `packages/assets/logo.iconset` |
| 8 | `packages/skills/viralRemake` |
| 6 | `packages/skills/workflow` |
| 5 | 多个业务技能包（vlogOral、tvcCommercial、aiComicDrama 等） |
| 5 | `packages/multiTenant/userWeb` |
| 4 | `packages/multiTenant/db` |

注意：以上是旧分支相对共同祖先的全部差异，不代表每个文件都仍需移植；部分能力可能已被上游 v2.1.0 官方实现，需要按模块做语义对比。

## 4. 建议移植顺序

### 第一批：低耦合基础定制

- `.env` 示例、`compose.yaml`、部署脚本和 README；
- hjtv 品牌名称、Logo、图标、启动页和文档；
- 国际化文案中仍未被上游覆盖的部分；
- 自包含技能包：`viralRemake`、`workflow`、`vlogOral`、`tvcCommercial`、`aiComicDrama`、`knowledgeExplainer`、`healingPictureBook`、`ecommerceLive`、`aiPetDrama` 等。

这些模块与新多租户 scaffold 的运行时耦合较低，适合先逐项对比并移植。

### 第二批：模型与媒体供应商能力

旧代码中可重点检查：

- `apps/server/src/routes/providers/connections/**`
- `apps/server/src/routes/providers/media/**`
- `apps/server/src/routes/multiTenant/providers/discoverModels.ts`
- 前端媒体模型发现、连接测试、网关渠道配置页面。

上游已重构 `packages/providers/**` 和模型设置结构，不能直接覆盖旧路由；应把“连接保存、模型发现、媒体测试、渠道适配”等能力适配到新 provider 接口。

### 第三批：多租户商业化后端

旧实现集中在：

- `apps/server/src/routes/multiTenant/org/**`
- `apps/server/src/routes/multiTenant/organizations/**`
- `apps/server/src/routes/multiTenant/billing/**`
- `apps/server/src/routes/multiTenant/redemptionCodes/**`
- `apps/server/src/routes/multiTenant/pluginMarket/**`
- `apps/server/src/routes/multiTenant/skills/**`
- `apps/server/src/routes/multiTenant/experts/**`
- `packages/multiTenant/{auth,billing,db,gateway,models,experts,sourceMapping,adminWeb,userWeb}`

上游 v2.1.0 已迁移为 `packages/multiTenantScaffold` 和新的 `packages/multiTenant/{auth,billing,market,models,platform,projects,space,storage,...}` 模块边界。旧的拆分包不能按原目录直接覆盖，需要把业务规则、数据库表、接口和权限迁移到新 scaffold 的扩展点中。

优先顺序建议：

1. 组织与成员；
2. 积分账户、账单与充值；
3. 兑换码；
4. 模型/供应商额度与计费；
5. 技能与插件私有市场；
6. 专家配置与业务技能。

### 第四批：Web 管理端与业务页面

重点旧文件：

- `apps/web/src/components/pointsBalancePill.vue`
- `apps/web/src/components/insufficientPointsDialog.vue`
- `apps/web/src/components/agent/conversation/expertBar.vue`
- `apps/web/src/components/settings/panels/experts/index.vue`
- `apps/web/src/components/settings/panels/mediaModel/discoverModelsDialog.vue`
- `apps/web/src/pages/home/pages/orgAdmin/index.vue`
- `apps/web/src/pages/home/pages/topics/index.vue`
- `apps/web/src/pages/home/pages/viralRemake/index.vue`
- `apps/web/src/pages/home/pages/viralRemake/skillsCatalogPanel.vue`
- `apps/web/src/lib/creationMode.ts`
- `apps/web/src/lib/gatewayChannels.ts`

前端需要按新版路由、状态管理、UI 组件和多租户 shell 重新接入，不建议直接复制旧页面覆盖。

### 第五批：移动端、桌面端和原生能力

- `apps/mobile/native/**`
- `apps/desktop/src/**`
- 浏览器、FFmpeg、MCP 等本地适配改动。

仅在当前发布范围确实需要时移植，并优先确认上游是否已包含同类修复。

## 5. 取回旧代码的常用命令

查看某个旧路径相对共同祖先的改动：

```powershell
git diff 4c38a988cf15864603b322baa1cf23be2e4f1bad 07af20f0 -- <path>
```

查看旧提交中的完整文件：

```powershell
git show 07af20f0:<path>
```

从备份分支创建逐模块移植分支：

```powershell
git switch -c port/<module> 142bbdfe
git checkout 07af20f0 -- <path>
```

不建议直接 cherry-pick 全部旧提交，因为旧多租户包结构、依赖名称、数据库 schema 和前端扩展机制均已发生架构级变化。

## 6. 工作区注意事项

- `白模/` 是本地用户数据目录，未被 Git 跟踪，合并和重置时应保留。
- 启动开发服务后，`apps/server/src/router.ts` 与 `apps/web/src/types/components.d.ts` 可能出现仅行尾或代码生成相关的状态变化；提交前应检查实际 diff，避免把无意义换行变化混入移植提交。
- 后续每移植一个模块，建议独立提交并执行：
  1. `bun install --frozen-lockfile`；
  2. 对应包类型检查或构建；
  3. `bun run dev:plugins`；
  4. 启动前后端验证核心接口和页面。

## 7. 已完成的增量移植

当前分支：`hgd/hjtv-app`。

| 提交 | 内容 | 验证 |
|---|---|---|
| `5193a3a6` | 恢复 hjtv 图标、Logo、favicon、README 与多语言说明文档；保留上游新版 `index.html` 挂载结构，仅合并标题和图标。 | Web 类型检查通过。 |
| `140c8d24` | 恢复 9 个业务技能包：电商直播、Vlog 口播、TVC、AI 漫剧、AI 宠物剧、治愈绘本、知识讲解、爆款翻拍、Seedance 导演。 | `/api/skills/list` 共识别 12 个技能。 |
| `43ee2f21` | 移植本地单机技能专家闭环：专家配置存储、列表/详情/乐观锁保存接口、Agent 提示词注入、会话 `expertId` 恢复、对话专家选择条、设置中心“技能专家”管理页。 | Server/Web 类型检查通过；`GET /api/experts/list`、`GET /api/experts/get`、正确/错误 revision 的 `PUT /api/experts/save` 均验证；Vite 可编译新增页面。 |
| `407ae37c` | 移植首页专家卡片：默认专家、悬停展开、搜索全部专家、灵感词填入、首条消息携带 `expertId`，并通过 `pendingAgentMessage` 注入会话。 | Web 类型检查通过；首页切换器、首页和会话模块均能被 Vite 正常编译。 |
| `57332ddc` | 移植爆款复刻入口：视频上传/切镜抽帧工作台、视频技能目录、`/api/viralRemake/analyze` 与 `/catalog` 本地接口、首页侧栏入口、`remake/` 目录放行、灵感词回跳专家会话。 | Server/Web 类型检查通过；Vite 可编译工作台；目录接口实测返回 662 个技能。FFmpeg 缺失时保留参考视频并走多模态分析降级路径。 |
| `c99ba873` | 移植热门题材页：专家搜索、技能筛选、灵感词卡片、侧栏入口，并复用首页专家选择与灵感回填。 | Web 类型检查和 Vite 编译通过；专家数据复用已验证的 `/api/experts/list`。 |
| `a011009a` | 补齐容器部署基础配置：新增匿名 `/api/health`、Docker/Compose 健康检查、宿主机端口与绑定地址参数、日志轮转和 `.env.example`。 | Server 类型检查、生产构建、Compose 配置和本机探活命令通过；`/api/health` 直连与 Vite 代理均返回 200。 |
| `4852f9d5` | 增强 Docker 构建稳定性：两个 apt 阶段增加下载重试，安装失败时刷新索引后重试。 | 完整 Docker 镜像构建成功；临时容器映射到 `127.0.0.1:13000` 后状态为 `healthy`，`/api/health` 与首页均返回 200。 |

专家配置保存在未跟踪的 `data/experts/config.json`，不会提交 API Key 或本地运行数据。

## 8. 专家模式边界

- 首页卡片、对话内选择、系统提示词注入、历史会话恢复和设置后台已经形成闭环。
- 旧版“一键成片/分步精修”等创作模式参数未恢复，因为其依赖旧创作编排和多租户计费链路，不属于本地专家提示词闭环。
- 定时任务、排队追问和子 Agent 委派路径不会在本轮重新计算专家提示词；这些路径仍需结合新版任务调度架构单独适配。

## 9. 爆款复刻端到端验证（2026-12-22）

已通过应用 FFmpeg 下载接口安装 Windows x64 FFmpeg/FFprobe `6.1.1`，并用 12 秒、6 个硬切场景的合成 MP4 验证：

- `PUT /api/workspaces/files/write` 可按前端协议上传视频到 `remake/`。
- `POST /api/viralRemake/analyze` 返回 `ffmpegReady=true`、时长 12 秒、6 个镜头及每镜时间码。
- 成功生成 `storyboard.jpg`、`shots/shot_001.jpg` 至 `shot_006.jpg`、`shots_manifest.json` 和 `VIDEO.md`。
- `GET /api/workspaces/files/read` 可读取生成图片，Content-Type 为 `image/jpeg`。
- 抽查故事板和镜头三联图，画面非空且与测试片段一致。

测试产物位于未跟踪的 `data/e2e-viral/` 与 `data/e2e-viral-upload/`，不会进入 Git。尚未实际发起 Agent 生成请求，以避免产生模型调用和项目会话写入。

## 10. 部署配置批次（2026-12-22）

提交 `a011009a` 已恢复最小容器运维能力：

- 新增 `GET /api/health`，返回 `{ status: "ok", uptimeSec }`，不依赖工作区请求头。
- `Dockerfile` 与 `compose.yaml` 增加容器健康检查；探活端口跟随 `TOONFLOW_SERVER_PORT`。
- Compose 支持 `TOONFLOW_HOST_BIND`、`TOONFLOW_HOST_PORT`、`TOONFLOW_ADVERTISE_LOOPBACK` 和 `TZ`，默认仍只绑定宿主机回环地址。
- 增加 JSON 日志轮转（单文件 20 MB、最多 5 个文件）。
- 新增 `.env.example`，只列当前代码实际消费或 Compose 插值使用的变量。

验证结果：

- `bun run routes` 已注册健康路由，`apps/server` TypeScript 检查通过。
- `bun scripts/build.ts` 生产服务端构建通过。
- 直连 `http://127.0.0.1:3000/api/health` 和 Vite 代理 `http://127.0.0.1:5173/api/health` 均返回 200。
- `docker compose config --quiet` 通过，容器内同款 Bun fetch 探活命令在宿主机验证通过。

旧版变量不能直接复制：

- `TOONFLOW_COS_*` 已被新版可插拔存储驱动和“设置 → 文件存储”替代；环境变量锁定方式为 `TOONFLOW_STORAGE` 加驱动字段对应的 `TOONFLOW_STORAGE_*`。
- `TOONFLOW_MULTI_TENANT_SECRET` 仍是外部 MySQL/多租户模式的有效主密钥；数据库连接和迁移主要在新版管理界面完成。
- `TOONFLOW_INITIAL_ADMIN_USER/PASSWORD`、`TOONFLOW_AUTO_ENABLE_MULTI_TENANT`、`HJTV_API_BASE_URL` 在当前 v2.1.0 代码中未发现对应读取逻辑，未写入示例，避免形成“已配置但不生效”的部署错觉。
- 旧 Compose 的 `10888` 创作站点端口属于旧多租户/创作进程编排；新版站点进程由多租户模块按需启动，未直接恢复固定端口映射。

完整镜像 `hjtv-app:hgd-merge` 已在本机构建成功。首次构建曾因 Debian 源临时 `502 Bad Gateway` 拉取 `libsamplerate0` 失败，加入 apt 重试后通过；临时容器启动耗时约 605 ms，Docker healthcheck 自动进入 `healthy`。

仍未覆盖：域名与 HTTPS 反向代理、远程开放端口的防火墙策略、MySQL 生产编排、对象存储驱动选型、数据卷备份恢复和镜像版本发布流程。

## 11. 创作入口浏览器冒烟（2026-12-22）

通过内置浏览器访问 `http://127.0.0.1:5173/#/home`，未点击最终发送、未产生模型会话：

- 爆款复刻页正常渲染，技能库 Tab 显示 `662 视频技能库`，上传区、工作目录和切镜参数可用。
- 热门题材页正常渲染 9 位专家；`vlogOral` 筛选后仅保留 Vlog 卡片。
- 点击 Vlog 灵感词后回到首页，创作输入框正确回填，专家选择条显示“Vlog 口播”，未自动发送消息。
- 设置中心“技能专家”页正常加载本地配置，显示 9 个专家、存储路径 `data/experts/config.json`、排序/显隐/编辑/保存等操作。
- 浏览器 error 日志为空；测试草稿已清空。

尚未执行“选择真实项目目录 → 发送首条消息 → Agent 实际响应”的模型链路 E2E，以避免产生真实会话、附件和模型调用。

## 12. 真实模型最小消息验证（2026-12-22）

经用户确认后执行一次最小真实模型调用。因内置浏览器自动化无法操作 Windows 原生目录选择器，使用与前端相同的本地服务接口完成会话创建和消息发送：

- 测试目录：`data/workspaces/e2e-expert-message/`，已写入最小 `画布1.json`。
- 模型：`aihf / GLM-5.3`，`thinkingLevel=low`，`expertId=vlogOral`。
- `POST /api/agent/create` 成功创建会话 `2026-12-22T01-35-03-535Z_01a29b63-436f-77a1-a565-49a9d41043ac.jsonl`。
- `POST /api/agent` 返回 200，事件流包含用户消息、文本增量、统计和 `done`；模型最终回复 `OK`，未调用工具。
- Token 统计：输入 `10965`、输出 `3`、总计 `10968`。
- 会话 JSONL 持久化 `customType=toonflowExpert` 且 `expertId=vlogOral`，同时记录模型与思考强度变更。
- `GET /api/agent/get` 可回读用户消息和助手 `OK` 回复。
- 服务端运行时代码确认：首轮非压缩、非分支消息会通过 `getExpertSystemPrompt(expertId)` 生成专家提示词并拼入 `systemPrompt`；历史会话读取时从 `toonflowExpert` 恢复 `expertId`。

该验证覆盖真实模型、会话落盘、历史读取和专家选择持久化；未验证浏览器内手动选择原生目录后的发送交互。测试会话和目录位于未跟踪的 `data/` 下。

## 13. 商业化 / 多租户差异复核与渠道适配（2026-12-22）

### 13.1 已被新版架构覆盖的旧模块

逐文件核对旧 `07af20f0` 与当前工作树后，以下能力不按旧目录覆盖，避免形成双套账务/组织系统：

| 旧实现 | 当前对应位置 | 结论 |
| --- | --- | --- |
| `multiTenant/redemptionCodes/*`、`user/redeemCode.ts` | `packages/multiTenant/billing` 的兑换码 schema、事务表、管理端 `admin/redeem.vue`、成员端 `member/accountWallet.vue` 和 `/own/redeem` 路由 | 新版已实现生成、哈希存储、停用、过期、幂等兑换和钱包流水，不恢复旧兑换码表。 |
| 钱包、订单、充值、支付状态、赠送批次 | `packages/multiTenant/billing` 的钱包、充值订单、支付驱动、回调和成员钱包页；`apps/web` 仍保留渠道钱包组件 | 外部渠道模式继续走 `/api/channel/wallet/*`；平台多租户模式走 billing 模块，二者不能混用。 |
| 组织、成员、子账号、限额 | `packages/multiTenant/projects/teamAdmin`、`packages/multiTenant/space` 与 scaffold 账号/组织骨架 | 需按新版团队/空间能力做配置和扩展，不恢复旧 `org/members` CRUD。 |
| 插件市场、技能市场、来源映射 | `packages/multiTenant/market`、`packages/multiTenant/sourceMapping` | 新版已有模块化边界；旧页面依赖旧管理端 API 和 COS 字段，需单独做数据/接口适配。 |
| 模型供应商发现、备用线路、网关连接 | `packages/providers`、`packages/multiTenant/models`、`packages/multiTenant/gateway` | 扩展机制已从旧连接记录改为代码型 adapter，不能直接恢复旧路由。 |

### 13.2 本次落地：hjtv 外部渠道地址可配置

提交 `287fcbb9 feat(channel): 支持 hjtv 渠道地址配置`：

- 新增 `apps/server/src/utils/channel/baseUrl.ts`，统一解析渠道地址。
- 优先级：`TOONFLOW_CHANNEL_BASE_URL` > `HJTV_API_BASE_URL` > `TOONFLOW_CHANNEL=hjtv` 生产默认 `https://api.huiyun-ai.cn` > 上游官方 `https://api.toonflow.net`。
- 拒绝带用户名/密码、查询参数、片段、空白和非法协议的地址；非生产环境选择 `hjtv` 但未配置地址时快速返回 503，避免误连正式环境。
- `TOONFLOW_CHANNEL=hjtv` 映射到当前渠道实现；保留新版 `localChannel`、多租户成员代理和账号变更校验。
- `.env.example` 与 `compose.yaml` 增加 `TOONFLOW_CHANNEL`、`TOONFLOW_CHANNEL_BASE_URL`、`HJTV_API_BASE_URL` 透传。

验证：

- Server TypeScript 检查通过。
- 地址解析器覆盖默认值、尾斜杠、通用变量优先级、hjtv 生产域名、非法凭据和开发环境缺省失败。
- 本地 mock 渠道监听 `127.0.0.1:3999`，以 `HJTV_API_BASE_URL` + `TOONFLOW_CHANNEL=hjtv` 启动服务后，`GET /api/channel/user/getCaptcha` 返回 mock 验证码，mock 日志确认收到 `/web/toonflow/user/getCaptcha`。
- `docker compose config --quiet` 通过；验证后已停止 mock 和临时后端，并以默认环境重启 `3000` 健康检查通过。

### 13.3 仍需明确的商业化方向

1. **外部 hjtv 渠道模式**：使用现有 `/api/channel/*` 账号、钱包、订单、支付和子账号接口；需要确认正式 API 域名、兼容版本和测试账号。旧生产默认域名已作为 `TOONFLOW_CHANNEL=hjtv` 的生产回退，但未用真实账号验证登录/支付。
2. **新版内置多租户计费模式**：小规模本地/单机可直接使用内置 SQLite 与 local 存储；外部 MySQL 或非默认存储驱动需要 `TOONFLOW_MULTI_TENANT_SECRET`、数据库/存储配置、初始化管理员、支付驱动和定价配置。会启用平台级钱包/兑换码/团队限额，不能与外部渠道余额同时作为同一账号事实源。
3. **组织/团队与市场迁移**：应基于 `packages/multiTenant/projects`、`space`、`market` 做扩展点适配，而不是恢复旧 `packages/multiTenant/adminWeb` 整站。

### 13.4 外部 hjtv 渠道契约复核（2026-12-22）

继续按外部渠道模式核对旧 `hjtv.ts` 与当前 `toonflow.ts`：

- 验证码、注册登录、忘记密码、模型目录、充值套餐、钱包活动、订单、兑换、支付、查单、用量统计、子账号、插件市场、探索社区等 API 路径与当前版本一致；前端仍通过 `/api/channel/*` 调用，无需恢复旧路由目录。
- 提交 `1dbbad3a fix(channel): 兼容 hjtv 同源广告素材与渠道错误提示`：
  - 首页广告 `imageUrl` 除远程 URL/空值外，允许旧 hjtv 后端返回的同源绝对路径（如 `/channel-assets/promo.svg`）。
  - 广告 `path` 跳转复用同一安全路径校验，拒绝协议相对 URL、反斜杠和控制字符。
  - 服务端渠道错误和未登录提示改为渠道中立文案，避免 hjtv 地址下仍提示 Toonflow 账号。
- 验证：Server TypeScript 检查通过；本地 mock hjtv 渠道返回同源图片广告后，`GET /api/channel/community/getAdvertisements` 返回 200，横幅和侧边广告均保留 `/channel-assets/promo.svg` 与站内跳转路径。
- 旧生产域名 `https://api.huiyun-ai.cn` 本次探测 TLS 握手失败（`unexpected EOF or 0 bytes`），官方 `https://api.toonflow.net/web/toonflow/user/getCaptcha` 正常。尚未使用真实 hjtv 账号验证登录、支付和兑换；需要可用 API 根地址、测试账号及短信/图形验证码配合。

本地启用方式（不提交 `.env`）：

```env
TOONFLOW_CHANNEL=hjtv
HJTV_API_BASE_URL=https://当前可用的-hjtv-渠道域名
```

### 13.5 新版内置计费隔离站点与兑换闭环（2026-12-22）

使用独立 Docker 卷 `hjtv-mt-e2e` 和容器 `hjtv-mt-e2e` 验证，端口仅映射到本机 `127.0.0.1:13001`，未复用开发环境 `data/`：

```powershell
docker volume create hjtv-mt-e2e
docker run -d --name hjtv-mt-e2e --init `
  -p 127.0.0.1:13001:10888 `
  -v hjtv-mt-e2e:/app/data `
  hjtv-app:hgd-billing `
  bun build/server/index.js --deploy lan sqlite local 10.255.255.1
```

首次管理员入口和随机密码保存在容器 `/app/data/teamSite/info.txt`，后台路径同时写入 `/app/data/teamSite/startup.json`。模块清单确认 `auth`、`billing`、`database`、`models`、`projects`、`space`、`team` 等 12 个模块均已预装。

已完成的真实接口/UI 验证：

1. 管理员登录后台，总览显示成员、Credits、待支付订单和兑换码指标；“账务与支付”包含账户余额、充值与支付、兑换码管理、任务记录。
2. 管理端创建测试成员和 `88.50 Credits` 兑换码；兑换码列表只返回前 5 位提示，SQLite `multiTenantRedeemCode.codeHash` 仅保存 SHA-256 哈希。
3. 成员登录创作端后初始余额为 0；调用 `POST /api/multiTenant/billing/own/redeem` 首次返回 `credited: true`，钱包余额、可用余额和流水均为 `88.5`，流水来源为 `redeem`。
4. 同一兑换码重复提交返回 `credited: false`，不新增流水；数据库兑换码状态为 `used`，并记录核销成员与时间。
5. 管理端兑换码页面显示该码已核销给测试成员。

补充移植旧版兑换防爆破能力，提交 `df556cbd feat(billing): 限制成员兑换失败尝试`：

- 新增 `packages/multiTenant/billing/server/redemptionRateLimit.ts`，按成员统计 60 秒窗口内的 4xx 业务失败和并发尝试，达到 10 次后返回 `429 REDEEM_RATE_LIMITED`。
- 限流包裹成员兑换入口 `redeemOwnCode`，不影响管理员生成、查询和停用兑换码。
- 该实现与旧版一致，是单进程内存计数；多实例/水平扩容时需替换为共享存储计数。
- billing 包 `tsc + vue-tsc` 通过，模块构建通过；一次性脚本验证前 10 次失败放行、第 11 次拦截。
- 重建 `hjtv-app:hgd-billing` 镜像并复用测试卷后，真实 HTTP 连续无效兑换返回 10 个 `404` 和第 11 个 `429`。

尚未覆盖：

- 未配置真实支付驱动、充值套餐和支付回调，因此充值到账、支付查单和回调幂等未做真实支付验证。
- 隔离站点尚未配置可用模型路由，模型调用的预占、结算、释放和团队代付未产生真实消费流水。
- 团队/组织限额、私有插件/技能市场和来源映射仍需按新版 `team`、`projects`、`space`、`market`、`sourceMapping` 模块扩展，不能恢复旧整站页面。
