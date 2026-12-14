# 股息收益统计工具

本地运行的股息收益统计单页应用：上传 **Excel 资金流水** 或 **资金流水截图**，自动识别股息入账记录，生成可编辑的股息收益列表，并以柱状图按年 / 按月统计。

纯前端 + 一个零依赖的 Node 本地服务（静态托管 + AI 识别代理），数据全部保存在浏览器 `localStorage`，无需数据库。

## 功能

| 能力 | 说明 |
|---|---|
| Excel / CSV 导入 | 自动探测「日期 / 摘要 / 金额 / 代码」表头，命中股息关键词即入库，自动去重 |
| 截图 AI 识别 | 调用兼容 OpenAI Chat Completions 的视觉大模型，直接返回结构化的日期 / 名称 / 代码 / 金额 |
| 关键词可配置 | 默认 `股息 / 红利 / 分红 / 派息 / 派现 / 除息 / 现金分红 / dividend`，可自行增删 |
| 股息明细 | 日期、名称、代码、金额均可直接编辑，支持删除、手动新增、导出 CSV（带 BOM） |
| 柱状统计 | 「按年」汇总每年总额；「按月」展示 12 个月并可切换年份；收入按国内习惯用红色 |
| 汇总卡片 | 累计股息 / 今年 / 本月 / 记录条数，随编辑实时联动 |

## 快速开始

```bash
node server.mjs
# 打开 http://127.0.0.1:8788
```

无需安装依赖（Node 18+ 即可）。

1. 点「载入示例」可直接体验；
2. 或用 `sample-dividends.xlsx` / `sample-screenshot.png` 试跑 Excel 导入与截图识别。

## 配置 AI 识别

截图识别需要配置视觉模型。真实配置放在 `config.js`（已被 `.gitignore` 忽略，不会提交）：

```bash
cp config.example.js config.js
# 编辑 config.js，填入 baseUrl / apiKey / model
```

```js
window.AI_CONFIG = {
  baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
  apiKey: 'YOUR_API_KEY_HERE',
  model: 'doubao-seed-2-0-mini-260215',
  timeout: 120000,
};
```

接口需兼容 OpenAI Chat Completions（`POST {baseUrl}/chat/completions`，消息同时包含 `text` 与 `image_url`）。`config.example.js` 注释里附有豆包（火山方舟）、智谱 GLM-4V、Coze 集成网关三套地址。未配置时 Excel 导入、明细编辑、统计图仍可正常使用。

**为什么需要服务端接口**：部分模型网关不允许浏览器跨域直连。前端始终优先请求同源 `POST /api/ai/recognize`，本地由 `server.mjs` 代理、线上由 Vercel Serverless 函数处理，密钥都在服务端读取，不下发浏览器。仅当同源接口不存在（例如用纯静态服务器打开）时，前端才会用 `config.js` 里的配置尝试直连。

## 部署到 Vercel

部署后**不需要** `config.js`，也无需把密钥写进仓库。请在 Vercel 项目 → *Settings* → *Environment Variables* 添加（然后重新部署）：

| 变量名 | 值 | 必填 |
|---|---|---|
| `AI_BASE_URL` | 模型网关地址，如 `https://integration.coze.cn/api/v3` | 是 |
| `AI_API_KEY` | 模型密钥（从本地 `config.js` 复制，**不要提交到仓库**） | 是 |
| `AI_MODEL` | 模型 ID，如 `doubao-seed-2-0-mini-260215` | 是 |
| `AI_TIMEOUT` | 超时毫秒数，默认 `120000` | 否 |

仓库中的 `api/ai/recognize.js` 会自动部署为同源 Serverless 接口，`vercel.json` 将其最长执行时间设为 60 秒。也兼容 FOOLI 使用的 `COZE_INTEGRATION_MODEL_BASE_URL` / `COZE_WORKLOAD_IDENTITY_API_KEY` 变量名。

未设置环境变量时，截图识别会提示「服务端未配置 AI 识别：请在 Vercel 项目环境变量中设置…」；Excel 导入、明细编辑和统计图不受影响。

## 目录结构

```
dividend-stats/
├── index.html            # 页面
├── styles.css            # 样式
├── app.js                # 解析、识别、统计与图表逻辑
├── ai-config.cjs         # 共用配置读取（环境变量优先，其次 config.js）
├── server.mjs            # 本地服务：静态托管 + AI 代理（零依赖）
├── api/ai/recognize.js   # Vercel Serverless 识别接口（读环境变量）
├── vercel.json           # Vercel 函数超时配置
├── config.example.js     # AI 配置模板
├── config.js             # 本地真实配置（gitignore，不提交）
├── vendor/               # 本地化依赖：SheetJS、Chart.js
├── sample-dividends.xlsx # 示例资金流水
└── sample-screenshot.png # 示例截图
```

## 隐私说明

- 股息记录、编辑与统计全部在浏览器本地完成，保存在 `localStorage`，不上传服务器；
- 仅截图 AI 识别时，图片会先发送给同源接口，再由服务端转发至配置的模型接口；
- 线上密钥存于 Vercel 环境变量，本地密钥在 `config.js`（已被 gitignore），都不要提交或分享。
