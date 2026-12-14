# 股息收益统计工具

上传 **Excel 资金流水** 或 **资金流水截图**，自动识别股息入账记录，生成可编辑的股息收益列表，并以柱状图按年 / 按月统计。

纯前端 + 零依赖的 Node 服务端（静态托管 + AI 识别代理），数据全部保存在浏览器 `localStorage`，无需数据库。

## 功能

| 能力 | 说明 |
|---|---|
| Excel / CSV 导入 | 自动探测「日期 / 摘要 / 金额 / 代码 / 券商」表头，命中股息关键词即入库，自动去重；无券商列时从摘要或文件名推断常见券商名 |
| 截图 AI 识别 | **豆包主 + 智谱备**自动降级，视觉大模型直接返回结构化的日期 / 名称 / 代码 / 券商 / 金额 |
| 关键词可配置 | 默认 `股息 / 红利 / 分红 / 派息 / 派现 / 除息 / 现金分红 / dividend`，可自行增删 |
| 股息明细 | 日期、名称、代码、**券商**、金额均可直接编辑；**点击表头按该列升 / 降序排列**（单个 ▲ / ▼ 指示，空值恒排末尾，排序偏好本地持久化）；支持删除、手动新增、导出 CSV（带 BOM，含券商列） |
| 柱状统计 | 「按年」汇总每年总额；「按月」展示 12 个月并可切换年份；**每根柱子上方标注对应金额**（≥1 万自动缩写为「万」，零值不标注）；收入按国内习惯用红色 |
| 汇总卡片 | 累计股息 / 今年 / 本月 / 记录条数，随编辑实时联动 |

> 说明：**Excel / CSV 导入是纯本地规则解析（SheetJS + 关键词），不调用大模型、不产生 API 费用**；只有截图识别才会请求 AI 接口。因此未配置密钥时表格导入、明细编辑、排序和统计图仍可正常使用。

## 图片识别方案

前端只把图片转成 data URL 发给同源 `POST /api/ai/recognize`，**密钥始终在服务端**。

| 角色 | 模型 | 网关 |
|---|---|---|
| 主力 | `doubao-seed-2-0-mini-260215` | `https://integration.coze.cn/api/v3`（与 FOOLI 持仓识别一致） |
| 备用 | `glm-4.1v-thinking-flash` | `https://open.bigmodel.cn/api/paas/v4` |

**降级触发**：网络异常、超时、HTTP 非 2xx、响应含 error、或返回内容无法解析为股息记录（例如模型停运提示）。主力成功就直接返回；失败自动换智谱，识别结果会标注本次实际使用的模型。

**响应兼容**：豆包网关固定返回 SSE 分片，智谱返回普通 JSON；模型还可能输出 Markdown 代码块或裸数组。前端统一解析，并兼容 `{"records":[...]}`、`[...]`、`{"lines":[...],"records":[...]}` 等格式。提示词要求模型先逐行转录原文再提取，实测可避免漏掉截图底部 / 跨年份的记录；同时要求输出 `broker`（券商 / APP 名，截图未出现则留空，不编造）。

## 快速开始

```bash
node server.mjs
# 打开 http://127.0.0.1:8788
```

无需安装依赖（Node 18+ 即可）。点「载入示例」可直接体验，或用 `sample-dividends.xlsx` / `sample-screenshot.png` 试跑。

## 配置 AI 识别

真实配置放在 `config.js`（已被 `.gitignore` 忽略，**不会提交**）：

```bash
cp config.example.js config.js
# 填入两个模型的 API Key
```

```js
window.AI_CONFIG = {
  primary:  { baseUrl: 'https://integration.coze.cn/api/v3',
              apiKey: 'YOUR_DOUBAO_API_KEY',
              model: 'doubao-seed-2-0-mini-260215' },
  fallback: { baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
              apiKey: 'YOUR_ZHIPU_API_KEY',
              model: 'glm-4.1v-thinking-flash' },
  timeout: 30000,
};
```

环境变量优先级高于 `config.js`：`AI_API_KEY`（或 `COZE_WORKLOAD_IDENTITY_API_KEY`）与 `ZHIPU_API_KEY`（或 `GLM_API_KEY`）为两个密钥；`AI_BASE_URL` / `AI_MODEL` / `ZHIPU_BASE_URL` / `ZHIPU_MODEL` / `AI_TIMEOUT` 可按需覆盖，均有默认值。单个模型默认超时 30 秒，以给 Vercel 60 秒函数上限留出降级重试时间。

只配置其中一个模型也可以：降级链会自动跳过未配置的那个。

## 部署到 Vercel

部署后**不需要** `config.js`，也无需把密钥写进仓库。在 Vercel 项目 → *Settings* → *Environment Variables* 添加：

| 变量名 | 值 | 必填 |
|---|---|---|
| `AI_API_KEY` | 豆包 / Coze 集成网关的 API Key | 是 |
| `ZHIPU_API_KEY` | 智谱开放平台的 API Key | 建议（否则无备用） |
| `AI_BASE_URL` | 默认 `https://integration.coze.cn/api/v3` | 否 |
| `AI_MODEL` | 默认 `doubao-seed-2-0-mini-260215` | 否 |
| `ZHIPU_BASE_URL` | 默认 `https://open.bigmodel.cn/api/paas/v4` | 否 |
| `ZHIPU_MODEL` | 默认 `glm-4.1v-thinking-flash` | 否 |
| `AI_TIMEOUT` | 默认 `30000`（毫秒） | 否 |

> 环境变量务必选 **Production** 作用域，并且**设置后要重新部署**（已有部署不会自动获得新变量）。

仓库中的 `api/ai/recognize.js` 会自动部署为同源 Serverless 接口，`vercel.json` 将其最长执行时间设为 60 秒。可访问 `/api/ai/status` 做只读自检，查看主力/备用模型是否都已读到配置以及识别到的环境变量名（**不返回密钥值**）。

若未配置任何密钥，截图识别会提示「服务端未配置 AI 识别…」；Excel 导入、明细编辑和统计图不受影响。

## 目录结构

```
dividend-stats/
├── index.html            # 页面
├── styles.css            # 样式
├── app.js                # 解析、识别、统计与图表逻辑
├── ai-config.cjs         # 双模型配置读取（环境变量优先，其次 config.js）
├── ai-recognize.cjs      # 服务端主备降级识别（豆包 → 智谱）
├── server.mjs            # 本地服务：静态托管 + AI 代理 + 自检（零依赖）
├── api/ai/recognize.js   # Vercel Serverless 识别接口
├── api/ai/status.js      # Vercel Serverless 只读自检
├── vercel.json           # Vercel 函数超时配置
├── config.example.js     # AI 配置模板（占位 Key）
├── config.js             # 本地真实配置（gitignore，不提交）
├── vendor/               # 本地化依赖：SheetJS、Chart.js
├── sample-dividends.xlsx # 示例资金流水
└── sample-screenshot.png # 示例截图
```

## 隐私说明

- 股息记录、编辑与统计全部在浏览器本地完成，保存在 `localStorage`，不上传服务器；
- 仅截图 AI 识别时，图片会先发给同源接口，再由服务端转发至豆包 / 智谱；
- 线上密钥存于 Vercel 环境变量，本地密钥在 `config.js`（已被 gitignore），都不要提交或分享；本地服务已禁止通过 HTTP 访问 `config.js` 等服务端文件。
