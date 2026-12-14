/* ============================================================
 * AI 识别配置模板 —— 豆包主 + 智谱备
 * ------------------------------------------------------------
 * 使用方式：cp config.example.js config.js，填入两个模型的 API Key。
 * config.js 已被 .gitignore 忽略，不会提交到仓库，请勿分享或提交密钥。
 *
 * 两个接口都兼容 OpenAI Chat Completions：
 *   POST {baseUrl}/chat/completions
 *   messages 中同时包含 text 与 image_url
 *
 * 备选模型可换成 glm-4v-flash（更快，但实测会漏识别部分行），
 * 也可换用火山方舟豆包：baseUrl 'https://ark.cn-beijing.volces.com/api/v3'。
 * ============================================================ */
window.AI_CONFIG = {
  primary: {
    id: 'doubao',
    label: '豆包（主）',
    baseUrl: 'https://integration.coze.cn/api/v3',
    apiKey: 'YOUR_DOUBAO_API_KEY',
    model: 'doubao-seed-2-0-mini-260215',
  },
  fallback: {
    id: 'zhipu',
    label: '智谱（备）',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    apiKey: 'YOUR_ZHIPU_API_KEY',
    model: 'glm-4.1v-thinking-flash',
  },
  timeout: 30000,
};
