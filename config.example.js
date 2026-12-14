/* ============================================================
 * AI 识别配置模板
 * ------------------------------------------------------------
 * 使用方式：复制本文件为 config.js，然后填入真实配置：
 *   cp config.example.js config.js
 *
 * config.js 已被 .gitignore 忽略，不会提交到仓库，请勿将其中的
 * 密钥提交或分享出去。
 *
 * 接口需兼容 OpenAI Chat Completions（POST {baseUrl}/chat/completions，
 * messages 中同时包含 text 与 image_url），例如：
 *   - 豆包（火山方舟）  baseUrl: 'https://ark.cn-beijing.volces.com/api/v3'
 *   - 智谱 GLM-4V      baseUrl: 'https://open.bigmodel.cn/api/paas/v4'
 *   - Coze 集成网关     baseUrl: 'https://integration.coze.cn/api/v3'
 * ============================================================ */
window.AI_CONFIG = {
  baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
  apiKey: 'YOUR_API_KEY_HERE',
  model: 'doubao-seed-2-0-mini-260215',
  timeout: 120000,
};
