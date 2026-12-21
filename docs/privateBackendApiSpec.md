# 汇境TV（hjtv-app）私有化后端接口逆向规范（Private Backend API Spec）

本文档根据客户端源码 [hjtv.ts](../apps/server/src/utils/channel/hjtv.ts)、[types.ts](../apps/server/src/utils/channel/types.ts)、[provider.ts](../apps/server/src/utils/media/provider.ts)、[anonymousData.ts](../apps/web/src/lib/anonymousData.ts) 及各路由校验规则逆向整理，作为自建私有化后端（默认基址 `https://api.huiyun-ai.cn`，支持环境变量 `HJTV_API_BASE_URL` 覆盖）的完整开发契约。

---

## 一、全局协议与鉴权约定

- **服务基址**：`HJTV_API_BASE_URL`（默认 `https://api.huiyun-ai.cn`）。
- **请求格式**：
  - `Accept: application/json`
  - 带请求体时：`Content-Type: application/json`
  - **禁止 3xx 重定向**（客户端使用 `fetch(..., { redirect: "error" })`）。
  - 超时时间：常规接口 20s，插件/作品提交接口 60s。
- **鉴权方式**：
  - 需登录的接口请求头携带：`Authorization: Bearer <token>`（由登录接口签发）。
- **统一响应包装**：
  ```json
  {
    "code": 200,
    "data": {},
    "message": "成功"
  }
  ```
  - 当 HTTP 状态码非 2xx 或 `code !== 200` 时，客户端视为失败，并将 `message` 透传给前端（401 表示未登录或 Token 失效）。
- **字段类型特别约定**：
  - 所有时间戳（`taskTimestamp`）均为 **毫秒级非负整数**（例如 `Date.now()`）。
  - 所有金额/积分字段允许数字或可转数字字符串（后端建议统一返回 number）。

---

## 二、用户与认证模块（5 个接口）

> 对应前端组件：[account/index.vue](../apps/web/src/components/settings/panels/account/index.vue)、[smsCodeButton.vue](../apps/web/src/components/settings/panels/account/smsCodeButton.vue)、[forgotPasswordDialog.vue](../apps/web/src/components/settings/panels/account/forgotPasswordDialog.vue)

### 1. 获取图形验证码
- **请求**：`GET /web/toonflow/user/getCaptcha`（无需鉴权）
- **响应 `data`**：
  ```json
  {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" ...>...</svg>",
    "captcha": "加密或签名后的验证码令牌"
  }
  ```
  - `svg` 与 `captcha` 均须为非空字符串；登录时客户端会将用户计算结果和 `originalCaptcha: captcha` 一并提交校验。

### 2. 发送短信验证码
- **请求**：`POST /web/toonflow/user/sendSmsCode`（无需鉴权）
  ```json
  {
    "phone": "13800138000",
    "verify": {
      "ticket": "人机验证票据或 direct",
      "randstr": "随机串或 direct"
    },
    "isForget": 1
  }
  ```
  - `isForget` 可选：`0` 或 `1`（找回密码场景传 `1`）。
  - 注：前端未配置 `VITE_TENCENT_CAPTCHA_APP_ID` 时，会传 `verify: { ticket: "direct", randstr: "direct" }`，自有后端可结合频控/IP 限流直接发短信，或自行接入验证服务。
- **响应 `data`**：正整数毫秒时间戳（允许下次重发的时间戳 `retryAt`，如 `Date.now() + 60000`）。

### 3. 用户注册
- **请求**：`POST /web/toonflow/user/register`（无需鉴权）
  ```json
  {
    "userName": "用户昵称",
    "phone": "13800138000",
    "password": "密码（>= 6 位）",
    "verificationCode": "短信验证码",
    "invitationCode": "可选邀请码"
  }
  ```
- **响应 `data`**：
  ```json
  {
    "userCode": "USER_10001"
  }
  ```

### 4. 用户登录
- **请求**：`POST /web/toonflow/user/login`（无需鉴权）
  ```json
  {
    "userName": "手机号或邮箱",
    "password": "密码",
    "captcha": "用户填写的图形验证码",
    "originalCaptcha": "getCaptcha 返回的 captcha"
  }
  ```
- **响应 `data`**：
  ```json
  {
    "token": "JWT 或随机 Bearer Token",
    "info": {
      "userName": "用户昵称",
      "phone": "13800138000"
    }
  }
  ```

### 5. 找回 / 重置密码
- **请求**：`POST /web/toonflow/user/forgotPassword`（无需鉴权）
  ```json
  {
    "phone": "13800138000",
    "verificationCode": "短信验证码",
    "newPassword": "新密码（>= 6 位）",
    "confirmPassword": "确认新密码"
  }
  ```
- **响应 `data`**：字符串提示（例如 `"密码重置成功"`）。

---

## 三、子账号 / API Key 凭证管理（3 个接口，均需鉴权）

> 对应前端组件：[subAccounts.vue](../apps/web/src/components/settings/panels/account/subAccounts.vue)

### 1. 查询子账号凭证列表
- **请求**：`GET /web/web/key/getKeyData?page=1&limit=20&key=`
- **响应 `data`**：
  ```json
  {
    "total": 1,
    "data": [
      {
        "id": 1,
        "name": "分镜团队专用 Key",
        "key": "sk-xxxx",
        "balance": 100.5,
        "groupId": 1,
        "quotaType": 1,
        "expirationType": 0,
        "expirationTime": 0,
        "creationTime": 1796000000000,
        "state": 1
      }
    ]
  }
  ```
  - `quotaType`：`0` 不限额，`1` 限额。
  - `expirationType`：`0` 永久有效，`1` 指定过期时间戳（`expirationTime`）。

### 2. 创建子账号凭证
- **请求**：`POST /web/web/key/addKey`
  ```json
  {
    "name": "凭证名称",
    "groupId": 1,
    "quotaType": 1,
    "expirationType": 1,
    "balance": 50,
    "expirationTime": 1798646400000
  }
  ```
  - `quotaType === 0` 时不传 `balance`；`expirationType === 0` 时不传 `expirationTime`。
- **响应 `data`**：`null` 或 `{}`（客户端只校验 `code === 200`）。

### 3. 删除子账号凭证
- **请求**：`POST /web/web/key/delKey`
  ```json
  { "id": 1 }
  ```
- **响应 `data`**：`null` 或 `{}`。

---

## 四、算力余额、消费统计与任务记录（4 个接口，均需鉴权）

> 对应前端组件：[homeAccount.vue](../apps/web/src/pages/home/homeAccount.vue)、[accountChart.vue](../apps/web/src/components/settings/panels/account/accountChart.vue)、[taskRecords.vue](../apps/web/src/components/settings/panels/account/taskRecords.vue)、[toonflowBalance.vue](../apps/web/src/pages/workspace/panels/canvas/components/toonflowBalance.vue)

### 1. 余额与近期每日消耗概览
- **请求**：`GET /web/web/pointsPreview/getPreviewData`
- **响应 `data`**：
  ```json
  {
    "totalPoints": 120.5,
    "bonusBalance": 20.0,
    "totalConsumption": 45.2,
    "daily": [
      { "date": "2026-12-09", "total": 12.3 }
    ]
  }
  ```
  - `date` 格式必须严格为 `YYYY-MM-DD`。

### 2. 消费趋势统计（最长 31 天）
- **请求**：`POST /web/web/pointsPreview/getUsageStatistics`
  ```json
  {
    "startTime": 1796000000000,
    "finishTime": 1796800000000,
    "groupBy": "model",
    "modelName": "可选模型过滤",
    "keyId": 1
  }
  ```
  - `groupBy`：`"model"` 或 `"key"`。
- **响应 `data`**：
  ```json
  {
    "summary": { "totalRequests": 42, "totalAmount": 18.5 },
    "dates": ["2026-12-09", "2026-12-10"],
    "series": [
      { "name": "deepseek-chat", "data": [8.5, 10.0] }
    ],
    "models": ["deepseek-chat"],
    "keys": [{ "id": 1, "name": "默认 Key" }]
  }
  ```
  - 每条 `series[i].data` 长度必须与 `dates` 长度完全一致（允许 `null`）。

### 3. 任务调用明细日志
- **请求**：`GET /web/web/operationLog/getOperationLog?page=1&limit=20&taskICode=`
- **响应 `data`**：
  ```json
  {
    "total": 1,
    "data": [
      {
        "id": 1001,
        "taskICode": "task_abc123",
        "modelName": "seedance-2.0",
        "price": 1.2,
        "timeConsuming": 15200,
        "state": 1,
        "extractUrl": "https://cdn.huiyun-ai.cn/result.mp4",
        "keyName": "默认 Key",
        "errorReason": "",
        "creationTime": 1796800000000,
        "completionTime": 1796800015200
      }
    ]
  }
  ```

### 4. 按时间段统计消耗总额
- **请求**：`POST /web/web/query/getPointsConsumption`
  ```json
  {
    "key": "可选凭证字符串",
    "startTime": 1796000000000,
    "finishTime": 1796800000000
  }
  ```
- **响应 `data`**：`{ "total": 18.5, "count": 42 }`

---

## 五、钱包、套餐、赠送金与支付（8 个接口，均需鉴权）

> 对应前端组件：[wallet.vue](../apps/web/src/components/settings/panels/account/wallet.vue)、[walletBonus.vue](../apps/web/src/components/settings/panels/account/walletBonus.vue)、[rechargeDialog.vue](../apps/web/src/components/settings/panels/account/rechargeDialog.vue)

### 1. 获取充值套餐
- **请求**：`GET /web/web/recharge/getRechargeData`
- **响应 `data`**：数组，每项包含：
  ```json
  [
    {
      "id": 1,
      "money": 100,
      "integral": 100,
      "describe": "入门套餐",
      "amount": 100,
      "points": 100,
      "bonusAmount": 20,
      "bonusRate": 0.2,
      "totalAmount": 120
    }
  ]
  ```

### 2. 获取充值协议与活动展示信息
- **请求**：`GET /web/web/recharge/getPresentation`
- **响应 `data`**：
  ```json
  {
    "agreement": {
      "title": "充值服务协议",
      "content": "协议正文（支持 Markdown）",
      "version": "1.0.0",
      "updatedAt": 1796000000000
    },
    "activities": [
      {
        "id": 1,
        "key": "double12",
        "title": "双十二加赠",
        "updatedAt": 1796000000000,
        "rechargeConfig": {
          "ruleType": "tiered",
          "scope": "all",
          "packageIds": [],
          "badge": "最高送30%",
          "summary": "活动摘要",
          "startsAt": null,
          "endsAt": 1798646400000
        }
      }
    ],
    "pricing": { "rechargeDiscount": 1, "agentFirstRecharge": false },
    "serverTime": 1796800000000
  }
  ```

### 3. 查询当前用户适用充值活动
- **请求**：`GET /web/web/recharge/getActivity`
- **响应 `data`**：
  - 无资格：
    ```json
    { "eligible": false, "firstRechargeDiscount": 1, "serverTime": 1796800000000 }
    ```
  - 有资格：
    ```json
    {
      "eligible": true,
      "firstRechargeDiscount": 1,
      "serverTime": 1796800000000,
      "name": "双十二加赠",
      "rate": 0.2,
      "rateMode": "tiered",
      "tiers": [
        { "upTo": 100, "rate": 0.2 },
        { "upTo": 1000, "rate": 0.25 }
      ],
      "expireMode": "days",
      "validDays": 30,
      "expiresAt": null,
      "startsAt": null,
      "endsAt": 1798646400000
    }
    ```
    - 校验约束：`tiers` 须按 `upTo` 严格递增；`expireMode === "days"` 时 `validDays` 非空，`"fixed"` 时 `expiresAt` 非空。

### 4. 查询赠送金批次明细
- **请求**：`GET /web/web/recharge/getBonusBatches?status=available&page=1&limit=20`（`status`：`available` / `used` / `expired`）
- **响应 `data`**：
  ```json
  {
    "total": 1,
    "data": [
      {
        "id": 1,
        "orderId": 10,
        "orderNumber": "ORD20261210001",
        "activityName": "双十二加赠",
        "source": "recharge",
        "expireMode": "days",
        "validDays": 30,
        "amount": 20,
        "available": 20,
        "used": 0,
        "expired": 0,
        "createdAt": 1796800000000,
        "expiresAt": 1799392000000,
        "status": "available"
      }
    ],
    "summary": {
      "availableAmount": 20,
      "expiringSoonAmount": 0,
      "nextExpiresAt": 1799392000000,
      "counts": { "available": 1, "used": 0, "expired": 0 }
    }
  }
  ```

### 5. 查询钱包订单记录
- **请求**：`GET /web/web/order/getOrder?page=1&limit=20`
- **响应 `data`**：
  ```json
  {
    "total": 1,
    "data": [
      {
        "id": 10,
        "goodsName": "充值 100 元",
        "amount": 100,
        "points": 100,
        "orderNumber": "ORD20261210001",
        "type": 1,
        "status": 1,
        "wayCode": "wechat",
        "creationTime": 1796800000000,
        "paymentTime": 1796800010000,
        "remark": "",
        "bonusAmount": 20,
        "bonusActivityName": "双十二加赠",
        "bonusExpireMode": "days",
        "bonusValidDays": 30,
        "bonusExpiresAt": 1799392000000
      }
    ]
  }
  ```

### 6. 兑换码充值
- **请求**：`POST /web/web/recharge/exchange` -> `{ "code": "兑换码" }`
- **响应 `data`**：`null` 或 `{}`。

### 7. 创建支付订单
- **请求**：`POST /web/web/recharge/pay`
  ```json
  {
    "comboId": 1,
    "payType": "wechat",
    "expectedAmount": 100,
    "expectedBonusAmount": 20,
    "expectedBonus": {
      "bonusAmount": 20,
      "bonusActivityName": "双十二加赠",
      "bonusExpireMode": "days",
      "bonusValidDays": 30,
      "bonusExpiresAt": 1799392000000
    }
  }
  ```
  - 自定义金额时：`comboId: -1` 并传 `customMoney`（>= 1，最多两位小数）。
- **响应 `data`**：
  ```json
  {
    "orderNumber": "ORD20261210001",
    "payUrl": "https://api.huiyun-ai.cn/pay/qr/ORD20261210001.png",
    "amount": 100,
    "bonusAmount": 20,
    "bonusActivityName": "双十二加赠",
    "bonusExpireMode": "days",
    "bonusValidDays": 30,
    "bonusExpiresAt": 1799392000000
  }
  ```
  - **强校验**：`payUrl` 必须为 `https://`；`payType === "wechat"` 时 `payUrl` 路径必须以 `.png` 结尾；`amount` 与 `expectedBonus` 各字段必须与请求完全一致（否则客户端报 409 提示活动已变化）。

### 8. 轮询支付订单状态
- **请求**：`GET /web/web/recharge/queryOrder?orderNumber=ORD20261210001`
- **响应 `data`**：`{ "status": 1 }`（整数状态码，具体含义与前端 `wallet.vue` 轮询一致）。

---

## 六、模型目录与供应商源码下发（4 个接口）

> 对应前端与多租户：[modelCatalog.vue](../apps/web/src/components/settings/panels/account/modelCatalog.vue)、[settings.ts](../apps/web/src/stores/settings.ts)、[mediaModel/index.vue](../apps/web/src/components/settings/panels/mediaModel/index.vue)、[provider.ts](../apps/server/src/utils/media/provider.ts)

### 1. 查询平台模型列表与计费规则（需鉴权）
- **请求**：`GET /web/web/model/getModelData?type=all`（`type`：`all` / `text` / `image` / `video` / `audio`）
- **响应 `data`**：数组，注意 `ability`、`quality`、`billingData` 均为 **JSON 字符串**：
  ```json
  [
    {
      "id": 1,
      "codeName": "deepseek-chat",
      "type": "text",
      "ability": "[\"对话\",\"剧本改写\"]",
      "quality": "[\"1080p\"]",
      "state": 1,
      "billingType": 0,
      "billingData": "{\"inputPrice\":2,\"outputPrice\":8}",
      "priceUnitKey": "CNY",
      "priceUnit": "元",
      "illustrate": "模型说明"
    }
  ]
  ```
  - `billingType` 校验对应关系：
    - `0`：必填 `inputPrice`、`outputPrice`（按百万 Token）
    - `1`：必填 `fixedPrice`（按次/固定计费）
    - `3`：必填 `steps` 阶梯数组（`[{ inputMinTokens, inputMaxTokens, outputMinTokens, outputMaxTokens, inputPrice, outputPrice }]`）
    - `4`：必填 `ruleText: { description: string }`
    - `5`：必填 `periods` 分时段计费 + `idleSteps`

### 2. 获取账号自动安装供应商源码（需鉴权）
- **请求**：`GET /web/web/provider/getProviderSource`
- **响应 `data`**：
  ```json
  {
    "language": "<TypeScript 源码字符串>",
    "media": "<TypeScript 源码字符串>"
  }
  ```
- **极重要源码规范**（客户端会用 Babel AST 静态校验，见 [provider.ts](../apps/server/src/utils/media/provider.ts#L495-L512)）：
  - `language` 字符串必须导出默认对象，**`id` 字段当前固定要求为 `"Toonflow"`**，包含 `label`、`apiUrl`（指向你们自己的模型网关）、`protocol`（如 `"openai-compatible"` / `"openai-responses"` 等）、`token`（可设为用户的渠道 Token 或平台 Key）、`models`（仅限 `type: "text"` 模型数组）。
  - `media` 字符串必须导出默认对象，**`id` 字段当前固定要求为 `"toonflow"`**，包含 `label`、`token`、`models`（图像/视频/音频模型数组）以及对应的执行函数（`image` / `video` / `audio`）。
  - 两者体积均不能超过 2 MB。

### 3. 获取内置公开供应商列表（无需鉴权）
- **请求**：`GET /web/toonflow/provider/getVendors?kind=language`（`kind`：`language` 或 `media`）
- **响应 `data`**：
  ```json
  [
    {
      "id": "openAiCompatible",
      "name": "OpenAI 兼容接口",
      "description": "说明",
      "updateTime": 1796000000000,
      "version": "1.0.0"
    }
  ]
  ```
  - `id` 必须符合小驼峰正则 `/^[a-z][a-zA-Z0-9]*$/`，且不能与 `"toonflow"` 重名。

### 4. 获取指定内置供应商源码（无需鉴权）
- **请求**：`GET /web/toonflow/provider/getVendorSource?id=openAiCompatible&kind=language`
- **响应 `data`**：包含供应商元信息，且在对应 `kind` 字段名下返回 TS 源码字符串（<= 2 MB）：
  ```json
  {
    "id": "openAiCompatible",
    "name": "OpenAI 兼容接口",
    "description": "说明",
    "updateTime": 1796000000000,
    "version": "1.0.0",
    "language": "export default { ... }"
  }
  ```

---

## 七、插件市场模块（7 个接口，均需鉴权）

> 对应前端与服务端：[pluginMarket/index.vue](../apps/web/src/components/settings/panels/pluginMarket/index.vue)、[uploadPluginDialog.vue](../apps/web/src/components/settings/panels/pluginMarket/uploadPluginDialog.vue)、[pluginMarket.ts](../apps/server/src/lib/pluginMarket.ts)

### 1. 分页查询插件列表
- **请求**：`POST /web/web/plugIn/getPlugIn`
  ```json
  {
    "page": 1,
    "limit": 20,
    "type": "all",
    "searchKeyword": "可选关键词"
  }
  ```
  - `type`：`node` / `tool` / `skill` / `agent` / `ext` / `all` / `my` / `collection`
- **响应 `data`**：
  ```json
  {
    "total": 1,
    "list": [
      {
        "id": 1,
        "identifier": "exampleNode",
        "type": "node",
        "name": "示例节点",
        "state": 1,
        "version": "1.0.0",
        "supplier": "汇境文化",
        "desc": "插件介绍",
        "link": "https://cdn.huiyun-ai.cn/plugins/exampleNode.umd.js",
        "fileName": "exampleNode.umd.js",
        "isCollected": false,
        "rejectReason": "",
        "tags": [{ "text": "官方", "color": "#409eff" }],
        "demoVideoUrl": "",
        "coverUrl": ""
      }
    ]
  }
  ```
  - `state`：`0` 审核中、`1` 已上架、`2` 已驳回；`state === 1` 时 `link` 和 `fileName` 必须非空。

### 2. 检查插件标识是否已存在
- **请求**：`POST /web/web/plugIn/getPluginExistence` -> `{ "plugins": [{ "type": "node", "identifier": "exampleNode" }] }`
- **响应 `data`**：`[{ "type": "node", "identifier": "exampleNode", "exists": true }]`

### 3. 收藏 / 取消收藏插件
- **请求**：`POST /web/web/plugIn/toggleCollection` -> `{ "pluginId": 1 }`
- **响应 `data`**：`{ "collected": true }`

### 4. 获取插件封面/演示视频直传签名
- **请求**：`POST /web/web/plugIn/getUploadSignature` -> `{ "kind": "cover", "fileName": "cover.png" }`（`kind` 为 `video` 或 `cover`）
- **响应 `data`**：
  ```json
  {
    "uploadUrl": "https://oss.huiyun-ai.cn/...",
    "fileKey": "hjtv/plugin/cover/xxx.png",
    "contentType": "image/png"
  }
  ```
  - `contentType` 限定为：`video/mp4`、`video/webm`、`image/jpeg`、`image/png`、`image/webp`。

### 5. 提交新插件
- **请求**：`POST /web/web/plugIn/uploadPlugin`
  ```json
  {
    "name": "插件名称",
    "identifier": "exampleNode",
    "type": "node",
    "desc": "描述",
    "fileBase64": "data:text/javascript;base64,...",
    "fileName": "exampleNode.umd.js",
    "version": "1.0.0",
    "demoVideoKey": "可选",
    "coverKey": "可选"
  }
  ```
- **响应 `data`**：字符串提示。

### 6. 重新提交 / 更新插件
- **请求**：`POST /web/web/plugIn/updatePlugin` -> 同上结构，增加 `"id": 1`，去掉 `identifier`（支持 `.js` 或 `.zip`）。
- **响应 `data`**：字符串提示。

### 7. 删除已提交插件
- **请求**：`POST /web/web/plugIn/deletePlugin` -> `{ "id": 1 }`
- **响应 `data`**：字符串提示。

---

## 八、探索社区与赞助商模块（7 个接口）

> 对应前端组件：[explore/index.vue](../apps/web/src/pages/home/pages/explore/index.vue)、[exploreDetail.vue](../apps/web/src/pages/home/pages/explore/exploreDetail.vue)、[publishWorkDialog.vue](../apps/web/src/pages/home/pages/explore/publishWorkDialog.vue)、[about/index.vue](../apps/web/src/components/settings/panels/about/index.vue)

### 多租户创作端如何选择作品来源

创作端通过 `POST /api/channel/community/getExploreProjects` 访问列表，需要创作会话、同源请求和 `x-toonflow-workspace: 1`。下文的“无需鉴权”仅指渠道上游。首页取 3 条，进入探索后每页取 24 条。

- 多租户开启且 `HJTV_API_BASE_URL` 留空时，列表、详情、制作过程和下载地址只读服务端数据目录下的 `exploreProjects.json`。文件不存在时列表返回 `200`、`source: "unconfigured"` 和空页，探索页显示“未开放”。已配置时为 `source: "local"`。本地目录不支持签名和投稿。
- 若已部署渠道服务，将 `HJTV_API_BASE_URL` 设为其 HTTP(S) 基址，可带代理路径前缀，不能包含账号密码、查询或片段。独立模式仍沿用原渠道默认地址。远端列表成功时创作端标记 `source: "cloud"`，失败保留错误和重试，不切换目录。此变量影响所有 hjtv 渠道业务。

本地目录的根对象包含下文第 1 节的 `categories` 和 `list` 两个数组，不含 `nextCursor`。每条作品按第 2 节的详情结构填写，可附加 `categoryId`、第 3 节的 `process` 对象和第 4 节的 HTTPS `downloadUrl`。分类和作品各自的 ID 必须唯一，指定的分类必须存在。服务端按文件顺序分页，支持分类筛选和标题、作者名、简介搜索。续页原样传入上一页的 `nextCursor`。

文件中的内容对该部署所有已登录创作账号公开，请仅收录已获准公开的内容。文件上限 8 MiB，每次请求重新读取，建议原子替换。文件不可读或目录格式错误时返回 `503`。服务端不会扫描私人工作区。详情通过 `hasProcess`、`hasDownload` 标记可用操作，列表和详情均不返回画布及下载地址。

### 1. 探索作品分页列表（无需鉴权）
- **请求**：`POST /v1/explore/getProjects` -> `{ "limit": 20, "cursor": "可选", "categoryId": "可选", "searchKeyword": "可选" }`
- **响应 `data`**：
  ```json
  {
    "categories": [{ "id": "shortDrama", "name": "短剧" }],
    "list": [
      {
        "id": "proj_1",
        "title": "作品标题",
        "coverUrl": "https://cdn.huiyun-ai.cn/cover.webp",
        "author": { "id": "u1", "name": "创作者", "avatarUrl": "" },
        "likeCount": 12,
        "collectionCount": 5
      }
    ],
    "nextCursor": null
  }
  ```

### 2. 作品详情（无需鉴权）
- **请求**：`POST /v1/explore/getProject` -> `{ "projectId": "proj_1" }`
- **响应 `data`**：在 `ExploreProject` 基础上增加 `description`（string）、`videoUrl`（HTTP/HTTPS 或空）、`shareUrl`（必须 HTTP/HTTPS）。

### 3. 作品制作过程 / 画布快照（无需鉴权）
- **请求**：`POST /v1/explore/getProcess` -> `{ "projectId": "proj_1" }`
- **响应 `data`**：
  ```json
  {
    "canvases": [
      {
        "id": "canvas_1",
        "name": "画布1",
        "nodes": [
          {
            "id": "n1",
            "label": "分镜节点",
            "position": { "x": 100, "y": 100 },
            "text": "文本内容",
            "prompt": "提示词",
            "media": { "type": "image", "url": "https://..." }
          }
        ],
        "edges": []
      }
    ]
  }
  ```

### 4. 获取作品工程压缩包下载链接（无需鉴权）
- **请求**：`POST /v1/explore/getDownload` -> `{ "projectId": "proj_1" }`
- **响应 `data`**：`{ "downloadUrl": "https://cdn.huiyun-ai.cn/project.zip" }`（必须 `https:`）。

### 5. 获取作品上传签名（需鉴权）
- **请求**：`POST /web/toonflow/explore/getUploadSignature` -> `{ "kind": "cover" | "video" | "download", "fileName": "demo.png" }`
- **响应 `data`**：
  ```json
  {
    "uploadUrl": "https://oss.huiyun-ai.cn/...",
    "fileKey": "hjtv/explore/cover/xxx.png",
    "contentType": "image/png"
  }
  ```
  - 支持扩展名：`jpg/jpeg -> image/jpeg`、`png -> image/png`、`webp -> image/webp`、`mp4 -> video/mp4`、`webm -> video/webm`、`zip -> application/zip`。
  - 注：已在 [hjtv.ts](../apps/server/src/utils/channel/hjtv.ts) 放宽 `fileKey` 前缀限制（只要非空安全相对路径即可）。

### 6. 提交探索作品（需鉴权）
- **请求**：`POST /web/toonflow/explore/uploadProject` -> `{ "title": "标题", "description": "可选", "coverKey": "...", "videoKey": "...", "downloadKey": "可选" }`
- **响应 `data`**：`{ "id": 1, "state": 0 }`

### 7. 赞助商列表（无需鉴权）
- **请求**：`POST /web/sponsor/getSponsorList`（`data: null`）
- **响应 `data`**：`[{ "id": 1, "name": "名称", "logoUrl": "https://...", "readme": "Markdown 介绍" }]`

---

## 九、外围平台接口（按需接入）

1. **匿名遥测上报**（默认已通过 `VITE_TELEMETRY_ENABLED` 暂停，开启后上报）
   - `POST https://api.huiyun-ai.cn/web/telemetry/report`
   - 请求体字段见 [anonymousData.ts](../apps/web/src/lib/anonymousData.ts#L121-L144)（含 `schemaVersion: 2`、`anonymousId`、`sessionId`、`sequence`、累计使用时长、`app`、`environment`、`usage`、`canvas`、`events`、`agent`）。
2. **桌面客户端自动更新**
   - 配置源：`https://api.huiyun-ai.cn/web/version/desktopUpdates`（见 [desktop/index.ts](../apps/server/src/utils/desktop/index.ts#L10)）。
   - 可直接使用仓库自带的 `apps/updateServer` 部署。
3. **首页广告**
   - 目前已切为本地配置 [homeAdvertisements.ts](../apps/server/src/utils/channel/homeAdvertisements.ts)；若未来改为后台动态控制，接口格式为 `HomeAdvertisements`（见 [types.ts](../apps/server/src/utils/channel/types.ts#L232-L256)）。

---

## 十、自有后端落地建议（数据库与排期）

### 推荐核心数据表
- `users`（id, user_code, user_name, phone, password_hash, invitation_code, created_at）
- `api_keys`（id, user_id, name, key, balance, group_id, quota_type, expiration_type, expiration_time, state）
- `wallets` & `wallet_bonus_batches` & `wallet_orders` & `redeem_codes`（主账户余额、赠送金有效期批次、微信/支付宝订单、兑换码）
- `usage_logs`（任务记录：`task_i_code`, `user_id`, `key_id`, `model_name`, `price`, `time_consuming`, `state`, `extract_url`, `creation_time`）
- `models` & `provider_sources`（平台支持模型及计费 JSON、`language`/`media` TS 源码）
- `plugins` & `plugin_collections`（插件元数据、状态、OSS 下载链接）
- `explore_projects` & `explore_categories` & `sponsors`（探索案例、过程快照 JSON、赞助商）

### 分期开发优先级
1. **P0（打通核心使用）**：用户登录/注册/验证码 + `getProviderSource` / `getModelData` + 对接你们自己的模型聚合网关（`apiUrl` + `token`）+ `getPreviewData` 余额查询。
2. **P1（商业化计费）**：子账号 Key（`getKeyData` / `addKey` / `delKey`）+ 钱包套餐/支付/兑换码 + 消费统计与调用日志。
3. **P2（生态与内容社区）**：内置供应商清单（`getVendors` / `getVendorSource`）+ 插件市场（7 个接口 + OSS 直传）+ 探索社区（6 个接口）+ 赞助商列表。
4. **P3（运维增强）**：桌面更新服务（`apps/updateServer`）+ 遥测采集接口（就绪后开启 `VITE_TELEMETRY_ENABLED=true`）。
