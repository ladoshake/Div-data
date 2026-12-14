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

**为什么需要 `server.mjs`**：部分模型网关不允许浏览器跨域直连，`server.mjs` 提供同源代理 `POST /api/ai/recognize`，由服务端读取 `config.js` 发起请求，密钥不经过浏览器直发。若使用了允许跨域的接口，前端也支持直连作为兜底。

## 目录结构

```
dividend-stats/
├── index.html            # 页面
├── styles.css            # 样式
├── app.js                # 解析、识别、统计与图表逻辑
├── server.mjs            # 本地服务：静态托管 + AI 代理（零依赖）
├── config.example.js     # AI 配置模板
├── config.js             # 本地真实配置（gitignore，不提交）
├── vendor/               # 本地化依赖：SheetJS、Chart.js
├── sample-dividends.xlsx # 示例资金流水
└── sample-screenshot.png # 示例截图
```

## 隐私说明

- 股息记录、编辑与统计全部在浏览器本地完成，保存在 `localStorage`，不上传服务器；
- 仅截图 AI 识别时，图片会发送至 `config.js` 中配置的模型接口；
- `config.js` 含密钥，请勿提交或分享。
