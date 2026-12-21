# 汇境TV 企业私有化部署与运维手册

本文面向企业 IT 运维团队，说明汇境TV的商业化单机部署、健康检查、数据备份和升级流程。示例中的域名、证书路径、数据库名、账号和密码均为占位值，实施时必须替换为企业自己的安全配置。

## 1. 部署边界

- 私有控制端口默认 `3000`，用于宿主控制、管理后台和获准的原生能力。该端口必须只绑定本机、管理内网或明确的访问白名单，禁止直接暴露到公网。
- 创作入口默认 `10888`，用于超管本人和普通账号登录创作 Web。公网部署应只通过 HTTPS 反向代理访问该端口。
- 当前 Compose 是单应用实例编排。真正多实例和零停机升级还需要集中式 MySQL、共享项目存储、负载均衡及统一的密钥管理；不能把单机 SQLite 或单机本地卷描述为高可用部署。
- `TOONFLOW_MULTI_TENANT_SECRET`、数据库密码、TLS 私钥和云供应商凭据不得写入镜像、Git、Compose 文件或普通文档。使用企业密钥管理系统、受限权限的 `.env` 或容器 Secret 注入。
- 多租户普通账号的 FFmpeg 请求采用进程内方法、格式、参数、滤镜和路径白名单，并在工作线程启动前再次校验输入；这定位为应用层沙箱，不等同于独立系统账号或容器级隔离。

## 2. 软硬件基线

| 项目 | 建议基线 |
| --- | --- |
| CPU 与内存 | 纯 CPU 场景建议 `4C8G` 起步；启用本地大模型、视频转码或较多并发时单独评估算力和临时磁盘 |
| 操作系统 | 主流 64 位 Linux 发行版，启用容器运行时的企业支持版本 |
| Docker | Docker Engine 24 或更高版本，Docker Compose v2 |
| Bun | 源码运行或自行构建时使用 Bun `1.4.5` |
| 数据库 | 外接 MySQL `5.7.44+` 或 `8.0`；生产优先 MySQL `8.0`，表使用 InnoDB 与 `utf8mb4` |
| 存储 | 持久化 `data/` 与 MySQL 数据目录；数据库和项目文件必须进入企业备份策略 |
| 网络 | 管理端口仅内网可达；创作入口经 HTTPS 反向代理；服务器使用稳定时间和时区 |

SQLite 只适用于单实例。多个应用实例必须连接同一个集中式 MySQL，并使用兼容的数据库结构版本。

## 3. 准备环境变量

复制模板：

```bash
cp .env.example .env
chmod 600 .env
```

生成 32 字节 Base64 多实例共享密钥：

```bash
openssl rand -base64 32
```

将输出写入 `TOONFLOW_MULTI_TENANT_SECRET`。MySQL 部署要求所有应用实例使用完全相同的密钥，因为供应商配置、模型执行快照等敏感数据依赖该密钥加密。

`.env` 中至少需要确认：

```dotenv
TOONFLOW_ADMIN_PORT=3000
TOONFLOW_CREATION_PORT=10888
TOONFLOW_CREATION_PUBLIC_URL=https://app.example.com
TOONFLOW_MULTI_TENANT_SECRET=<32 字节 Base64 密钥>
TOONFLOW_INITIAL_ADMIN_USER=
TOONFLOW_INITIAL_ADMIN_PASSWORD=
TOONFLOW_AUTO_ENABLE_MULTI_TENANT=
TZ=Asia/Shanghai

TOONFLOW_DB_NAME=toonflow
TOONFLOW_DB_USER=toonflow
TOONFLOW_DB_PASSWORD=<独立强密码>
```

Compose 的 `mysql` profile 将 `TOONFLOW_DB_PASSWORD` 同时用于 `MYSQL_PASSWORD` 和 `MYSQL_ROOT_PASSWORD`，未设置时会在启动前直接报错；需要独立 root 密码的生产环境应直接管理外部 MySQL，不要把 root 凭据用于应用数据源。禁止复用管理员密码、数据库密码和共享密钥。`.env`、备份文件和数据库导出不得提交到 Git。

首次云端部署可通过以下三个环境变量完成幂等引导：

- `TOONFLOW_INITIAL_ADMIN_USER`：首个超级管理员账号；与密码同时非空时才触发引导。
- `TOONFLOW_INITIAL_ADMIN_PASSWORD`：首个超级管理员密码，必须为 `8–128` 个字符；不得写入 Compose 文件、镜像或工单。
- `TOONFLOW_AUTO_ENABLE_MULTI_TENANT`：设为 `1` 或 `true` 时，在首次创建超级管理员后自动开启多租户并启动 `10888` 创作入口。
- `TOONFLOW_CREATION_PUBLIC_URL`：创作端对外访问的 HTTPS 根地址，例如 `https://app.example.com`。只接受不含账号密码的 HTTP(S) 地址，非法值会被忽略；反向代理部署必须配置，否则前端只能依据当前浏览器地址推断创作入口。

如果数据库中已经存在超级管理员，启动过程会跳过环境变量引导，不覆盖现有账号或密码。**首次上线创建完成后建议从 `.env` 移除初始密码变量并重启服务**，后续轮换仍通过已认证管理入口执行。

多租户部署未设置 `HJTV_API_BASE_URL` 时，探索页只读取 `data/exploreProjects.json`（容器内为 `/app/data/exploreProjects.json`），文件缺省时显示“未开放”。已有渠道后端时可配置其基址，服务需提供 `POST /v1/explore/getProjects` 等渠道接口。此变量也会影响账号、钱包等渠道请求，请仅指向可信服务。详见[探索作品来源与目录格式](privateBackendApiSpec.md#多租户创作端如何选择作品来源)。

## 4. 方式 A：Docker Compose + 外接企业 MySQL

适用于企业已有 MySQL 高可用集群、托管数据库或独立数据库服务器。

### 4.1 启动应用容器

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f toonflow
```

默认映射：

- `127.0.0.1:3000`：私有控制入口，仅本机或受控内网访问。
- `10888`：创作入口，由反向代理或内网负载均衡接收。

### 4.2 配置外接 MySQL

应用通过 `data/multiTenant/dataSource.json` 连接数据库，不使用浏览器可编辑的全局设置保存数据库密码。先在仓库外或受限的部署目录准备配置文件，实际值从密钥管理系统取得：

```json
{
  "provider": "mysql",
  "mysql": {
    "host": "<企业 MySQL 主机名>",
    "port": 3306,
    "database": "<数据库名>",
    "user": "<应用数据库账号>",
    "password": "<应用数据库密码>"
  }
}
```

数据库账号只授予该业务库所需权限，不授予全局管理权限。使用 TLS 时按现有数据源 schema 提供 `ssl.ca`，生产环境不得关闭证书校验。

将配置放入 Compose 数据卷：

```bash
docker compose cp ./deploy/multiTenant toonflow:/app/data/
docker compose exec -u 0 toonflow chown -R bun:bun /app/data/multiTenant
docker compose exec -u 0 toonflow chmod 600 /app/data/multiTenant/dataSource.json
docker compose restart toonflow
docker compose exec toonflow bun -e 'const r = await fetch("http://127.0.0.1:3000/api/health"); console.log(r.status, await r.text()); process.exit(r.ok ? 0 : 1)'
```

上面的 `deploy/multiTenant/dataSource.json` 是运维设备上的临时配置文件。完成后删除临时副本时，必须遵守企业密钥和备份管理规定；不要删除线上数据卷中的正式配置。

## 5. 方式 B：Docker Compose 内置 MySQL 8.0

适用于希望由 Compose 管理数据库的单机生产或测试部署。先完成 `.env` 配置，尤其是数据库密码 `TOONFLOW_DB_PASSWORD` 和共享密钥。

```bash
docker compose --profile mysql up -d --build
docker compose --profile mysql ps
docker compose logs -f mysql
```

内置 MySQL 使用 `mysql:8.0`、InnoDB、`utf8mb4`，数据保存在独立命名卷中。数据库服务不映射宿主机端口，只在 Compose 内部网络供应用访问。

内置数据库的数据源配置：

```json
{
  "provider": "mysql",
  "mysql": {
    "host": "mysql",
    "port": 3306,
    "database": "toonflow",
    "user": "toonflow",
    "password": "<与 TOONFLOW_DB_PASSWORD 相同>"
  }
}
```

将配置写入应用数据卷并验证：

```bash
docker compose cp ./deploy/multiTenant toonflow:/app/data/
docker compose exec -u 0 toonflow chown -R bun:bun /app/data/multiTenant
docker compose exec -u 0 toonflow chmod 600 /app/data/multiTenant/dataSource.json
docker compose restart toonflow
docker compose exec toonflow bun -e 'const r = await fetch("http://127.0.0.1:3000/api/health"); console.log(r.status, await r.text()); process.exit(r.ok ? 0 : 1)'
```

如果启动后健康检查为 `503`，查看应用日志确认数据源配置是否损坏、MySQL 是否健康以及网络是否可达。日志不会输出数据库密码。

## 6. 健康检查与就绪探针

`GET /api/health` 在私有 `3000` 和创作 `10888` 上均提供匿名只读探针，不要求 Cookie 或账号。

健康时返回 HTTP `200`：

```json
{
  "code": 200,
  "data": {
    "status": "ok",
    "uptimeSec": 120,
    "multiTenantEnabled": true,
    "database": "ok",
    "secretReady": true
  },
  "message": "成功"
}
```

数据源损坏或已配置但无法在 2 秒内完成 `ping` 时返回 HTTP `503`：

```json
{
  "code": 503,
  "data": {
    "status": "degraded",
    "uptimeSec": 120,
    "multiTenantEnabled": true,
    "database": "unavailable",
    "secretReady": true
  },
  "message": "数据源不可用"
}
```

未配置数据源时返回 HTTP `200` 和 `"database": "unconfigured"`。探针不会返回主机地址、端口、库名、文件路径、SQL、版本或凭据。

建议：

- Docker 使用镜像内置的 `HEALTHCHECK`。
- Kubernetes 的 readinessProbe 检查 `/api/health`，连续失败后摘除实例。
- Nginx/SLB 健康检查只请求 `/api/health`，不要请求需要登录的页面或静态首页。
- `secretReady: false` 表示 MySQL 模式缺少合法共享密钥。该实例可能回答数据源 `ping`，但模型供应商和执行快照相关能力不可视为完整就绪，发布前必须修复。

## 7. Nginx 双域名 HTTPS 反向代理

生产环境建议把管理端与创作端拆成两个域名，并让 `TOONFLOW_CREATION_PUBLIC_URL` 指向创作端域名。以下模板将 `admin.example.com` 代理到私有控制端口 `3000`，将 `app.example.com` 代理到创作端口 `10888`。管理端必须继续叠加 VPN、来源白名单、堡垒机或 mTLS，不能因为配置了域名就公开暴露。

```nginx
# 管理端：仅允许受控网络访问。
server {
    listen 443 ssl http2;
    server_name admin.example.com;

    ssl_certificate     /etc/nginx/tls/admin-fullchain.pem;
    ssl_certificate_key /etc/nginx/tls/admin-private.key;
    ssl_protocols TLSv1.2 TLSv1.3;

    allow 10.0.0.0/8;
    allow 172.16.0.0/12;
    allow 192.168.0.0/16;
    deny all;

    client_max_body_size 100m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header Connection "";
        proxy_read_timeout 3600s;
    }
}

# 创作端：公网 HTTPS，SSE / NDJSON 必须关闭代理缓冲。
server {
    listen 443 ssl http2;
    server_name app.example.com;

    ssl_certificate     /etc/nginx/tls/app-fullchain.pem;
    ssl_certificate_key /etc/nginx/tls/app-private.key;
    ssl_protocols TLSv1.2 TLSv1.3;

    client_max_body_size 100m;

    location = /api/health {
        proxy_pass http://127.0.0.1:10888/api/health;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_connect_timeout 5s;
        proxy_read_timeout 5s;
        access_log off;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:10888;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
        add_header X-Accel-Buffering no always;
    }

    location / {
        proxy_pass http://127.0.0.1:10888;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 3600s;
    }
}
```

Compose 已将 `3000` 与 `10888` 都绑定到 `127.0.0.1`。不要改成 `0.0.0.0:3000`，远程管理优先使用 SSH 隧道、VPN 或零信任访问代理。

本地双端联调默认使用 `5173` 管理端和 `5174` 创作端：

```bash
# 终端 1：启动业务后端（私有控制端口 3000，开启多租户后同时监听 10888）
TOONFLOW_CREATION_PUBLIC_URL=http://localhost:5174 bun run dev:server

# 终端 2：管理端开发页面
bun run dev:web

# 终端 3：创作端开发页面
bun run dev:web:creation
```

管理端页面访问 `http://localhost:5173`，创作端页面访问 `http://localhost:5174`。创作端 Vite 会把 `/api` 代理到 `10888`；管理端 Vite 会代理到 `3000`。如果使用其他端口，同时调整 `TOONFLOW_SERVER_PORT`、`TOONFLOW_CREATION_PORT`、`TOONFLOW_WEB_PORT` 与 `TOONFLOW_PROXY_PORT`，不要只改页面端口。

## 8. 数据库与数据目录备份

备份必须同时覆盖 MySQL 业务数据和 `/app/data`。只备份其中一部分不能保证模型配置、项目文件和数据库引用一致。

### 8.1 MySQL 逻辑备份

使用企业的密码注入方式，避免把密码写入命令历史。以下命令将 dump 输出到受限目录，并跳过 `DROP TABLE` 语句，恢复时只能导入新建的空数据库：

```bash
mkdir -p backups
docker compose --profile mysql exec -T \
  mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump --single-transaction --quick \
  --routines --triggers --skip-add-drop-table --no-create-db -u root toonflow' \
  | gzip > "backups/toonflow-mysql-$(date +%Y%m%d-%H%M%S).sql.gz"
```

外接 MySQL 使用同一参数，在受控的数据库客户端或备份主机执行。备份完成后校验 gzip、文件大小和校验和，并执行定期恢复演练。

### 8.2 应用数据目录备份

为保证文件一致，备份前停止应用容器，备份完成后重新启动：

```bash
backupDir="backups/data-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$backupDir"
docker compose stop toonflow
docker compose cp toonflow:/app/data/. "$backupDir/"
docker compose start toonflow
```

如果企业存储支持一致性快照，也可在冻结写入后对数据卷做快照。不要把正在运行的 SQLite 文件直接复制到共享网络目录。

### 8.3 恢复演练

1. 在隔离环境创建新的空 MySQL 数据库，不使用生产库。
2. 将 dump 导入新库，核对表、结构版本和关键记录。
3. 将应用数据恢复到独立数据目录，不覆盖现有生产目录。
4. 使用同一 `TOONFLOW_MULTI_TENANT_SECRET` 启动隔离实例，检查 `/api/health`、登录、项目读取、供应商配置和模型账务只读数据。
5. 只有完成验证并取得明确变更批准后，才切换生产连接。

任何生产库覆盖、删表、清空卷或删除备份都必须先取得针对具体环境、对象和影响范围的明确确认。不得使用 `docker compose down -v` 清理数据卷。

## 9. 共享密钥生成与轮换

生成：

```bash
openssl rand -base64 32
```

要求：

- 输出必须是 32 字节标准 Base64，应用会校验长度和编码；过期或被截断的值会被判定为未配置。
- 同一部署的所有应用实例必须共享同一密钥。
- 密钥放入容器 Secret 或受限权限的环境变量，不写入镜像、Compose、日志和工单附件。
- 当前不要直接替换已有 MySQL 部署的密钥。已有供应商配置、模型路由和执行快照使用旧密钥加密，直接换值会导致无法解密。
- 轮换必须先完成完整备份，停止相关写入和任务，使用受控的数据导出、解密和重新加密迁移，再让全部实例同时切换到新密钥。迁移后保持旧密钥只读可用一段时间，完成核验和回滚窗口后再按企业密钥销毁流程处理。
- SQLite 单机模式默认使用 `data/multiTenant/modelSecret.key`，权限应为 `0600`，不得复制到不同部署或共享网络目录。

## 10. 零停机升级 Checklist

当前 Compose 是单实例，容器替换期间可能出现短暂连接中断，不应宣称单机 Compose 已实现真正零停机。真正零停机需要至少两个应用实例、集中式 MySQL、共享项目存储、负载均衡和统一密钥管理。

升级前：

- [ ] 确认目标版本、变更说明、数据库兼容性和回滚版本。
- [ ] 完成 MySQL dump 与 `/app/data` 一致性备份，记录校验和。
- [ ] 所有实例的 `TOONFLOW_MULTI_TENANT_SECRET` 与数据库配置一致。
- [ ] `/api/health` 当前为 `200`，数据库 `ok`，`secretReady` 为 `true`。
- [ ] 检查磁盘、日志轮转、MySQL 连接数、慢查询和进行中的模型任务。
- [ ] 禁止在迁移、发布或失败回滚步骤中自动删除数据、表、卷或 OSS 对象。

滚动升级：

- [ ] 从负载均衡摘除一个实例，或先停止单实例。
- [ ] 启动新版本，等待镜像健康检查通过。
- [ ] 验证 `/api/health`、管理登录、创作登录、项目读取、流式响应和关键模型读写。
- [ ] 重新接回负载均衡，观察错误率、延迟、数据库连接和后台任务。
- [ ] 再逐台升级其余实例，绝不同时替换全部节点。

单机 Compose 用以下命令完成受控替换：

```bash
docker compose pull
docker compose up -d --no-deps --build toonflow
docker compose ps
docker compose logs --tail=200 toonflow
```

若健康检查持续失败：

1. 立即从负载均衡摘除失败实例。
2. 保留日志和失败现场，不删除数据卷。
3. 按兼容性判断回退到上一应用镜像；数据库迁移回退必须单独评估，禁止盲目执行破坏性回滚。
4. 修复配置或版本问题后重新走隔离验证与灰度流程。

## 11. 日常运维

```bash
docker compose ps
docker compose logs --tail=200 toonflow
docker compose logs --tail=200 mysql
docker compose exec toonflow bun -e 'const r = await fetch("http://127.0.0.1:3000/api/health"); console.log(r.status, await r.text())'
```

重点监控：

- `/api/health` 的 HTTP 状态、数据库状态、`secretReady` 和运行时长变化。
- 容器重启次数、OOM、磁盘使用率和 json-file 日志轮转。
- MySQL 连接数、InnoDB 健康、慢查询、备份成功率和恢复演练结果。
- HTTPS 证书有效期、反向代理 5xx、流式连接中断和请求超时。
- `SIGINT` / `SIGTERM` 后的退出耗时。服务会依次停止多租户运行时、HTTP 服务、自动化任务和缓存数据库连接，8 秒后仍未结束则兜底退出，避免容器滚动更新卡死。

## 12. 腾讯云 COS 私有插件广场

企业私有插件广场可选使用腾讯云 COS 保存插件主包、封面和演示视频。服务端只从环境变量读取 COS 凭据，不把 SecretId、SecretKey 写入数据库、设置接口、前端响应或日志。

### 12.1 环境变量

在部署平台的 Secret 或权限为 `0600` 的 `.env` 中配置：

```dotenv
TOONFLOW_COS_SECRET_ID=
TOONFLOW_COS_SECRET_KEY=
TOONFLOW_COS_BUCKET=hjtv-plugins-1250000000
TOONFLOW_COS_REGION=ap-guangzhou
TOONFLOW_COS_PREFIX=plugins/
TOONFLOW_COS_PUBLIC_BASE_URL=
TOONFLOW_COS_SIGNED_URL_TTL_SECONDS=600
```

- `TOONFLOW_COS_PREFIX` 可省略，默认 `plugins/`。服务端会去除前导 `/` 并补齐尾部 `/`。
- `TOONFLOW_COS_PUBLIC_BASE_URL` 只接受 HTTPS 自定义域名或 CDN origin，适用于开启签名参数透传且回源 Host 为 COS 源站域名的 CDN 加速域名。
- `TOONFLOW_COS_SIGNED_URL_TTL_SECONDS` 合法范围为 `60..3600`，默认 `600`。
- 插件主包上传后会生成短时 GET 预览/下载 URL。COS 桶不需要开放公共读。
- 预签名 URL 的 `q-ak` 仅包含最小权限 CAM 子账号的访问标识与临时签名参数；`SecretKey` 始终只保存在服务端，不会出现在 URL、前端响应或日志中。

### 12.2 CAM 最小权限

为应用创建独立 CAM 子账号或角色，仅授予当前桶和插件前缀的以下动作：

- `cos:HeadBucket`：后台连接探活。
- `cos:PutObject`：上传插件主包、封面和演示视频。
- `cos:GetObject`：签名下载与预览。

不要授予 `cos:DeleteObject`、批量删除、版本删除或桶管理权限。应用本身也不提供 COS 删除接口；后台“下架”只更新数据库 `state = offline`，不会删除 COS 对象。

示例策略中的地域、APPID、桶名均为占位值，实施时必须替换：

```json
{
  "version": "2.0",
  "statement": [
    {
      "effect": "allow",
      "action": [
        "cos:HeadBucket",
        "cos:PutObject",
        "cos:GetObject"
      ],
      "resource": [
        "qcs::cos:ap-guangzhou:uid/1250000000:hjtv-plugins-1250000000/",
        "qcs::cos:ap-guangzhou:uid/1250000000:hjtv-plugins-1250000000/plugins/*"
      ]
    }
  ]
}
```

如企业另有 KMS、CDN 回源鉴权或网络出口控制，应继续叠加，不要用扩大桶公共读或授予账号全量 COS 权限来规避配置问题。连接探活成功只表示 HEAD 签名可用；插件发布和下载仍应在隔离桶或隔离前缀验证。

## 13. 多租户普通账号安全边界

- 普通账号 FFmpeg 只允许显式列出的 fluent 方法与操作，格式、输入输出选项、滤镜和路径均按白名单校验；工作线程会在真正启动子进程前再次检查输入文件链和文件头，降低替换文件的 TOCTOU 风险。
- 普通账号查询 FFmpeg 状态时返回脱敏结果：不返回宿主目录、工具路径或底层错误文案，`sources` 为空。
- 多租户开启后，非明确 `admin` 身份统一按受限租户处理；临时对话记录 `ownerRole` 与归属，关闭清理前复核目录链。
- 素材读写路由校验同源页面来源，写操作继续使用应用请求校验；素材分页游标按账号目录独立限制为 4 个，并设全局 128 个上限。
- 普通账号的全局技能只读权限限定为已启用技能目录，禁用技能和技能根目录枚举返回 `403`。
- 节点服务会合并节点头与内嵌工具的 `localModels` 声明并参与普通账号插件准入校验；常见英文与中文高危工具标签会被拒绝。
- 个性化文档底层文件系统异常返回泛化错误，不回传宿主机绝对路径；临时会话目录位于 `multiTenant/singleAgent/<userId>/<sessionId>`，关闭清理前复核目录链与归属。
