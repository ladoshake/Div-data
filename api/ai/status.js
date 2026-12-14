/* ============================================================
 * Vercel Serverless Function：/api/ai/status
 * ------------------------------------------------------------
 * 只读自检：报告主力/备用模型的配置状态（不返回任何密钥值）。
 * ============================================================ */
const { getProviders, isConfigured } = require('../../ai-config.cjs');

const ENV_NAMES = [
  'AI_BASE_URL', 'AI_API_KEY', 'AI_MODEL', 'AI_TIMEOUT',
  'COZE_INTEGRATION_MODEL_BASE_URL', 'COZE_WORKLOAD_IDENTITY_API_KEY',
  'ZHIPU_BASE_URL', 'ZHIPU_API_KEY', 'ZHIPU_MODEL',
  'GLM_BASE_URL', 'GLM_API_KEY', 'GLM_MODEL',
];

module.exports = function handler(req, res) {
  const providers = getProviders().map(p => ({
    id: p.id, label: p.label, role: p.role,
    configured: isConfigured(p),
    model: p.model,
    baseUrl: p.baseUrl,
    hasApiKey: isConfigured(p),
    placeholderKey: p.apiKey === 'YOUR_API_KEY_HERE' || p.apiKey === 'YOUR_DOUBAO_API_KEY' || p.apiKey === 'YOUR_ZHIPU_API_KEY',
  }));
  const seenEnv = ENV_NAMES.filter(n => process.env[n] && String(process.env[n]).trim());
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = 200;
  res.end(JSON.stringify({
    configured: providers.some(p => p.configured),
    providers,
    seenEnvVariableNames: seenEnv,
    note: providers[0].configured
      ? (providers[1].configured ? '豆包主 + 智谱备均已配置' : '仅主力已配置，故障时将无备用')
      : '主力未配置：请检查 AI_API_KEY（及 ZHIPU_API_KEY）的变量名、Production 作用域，并在设置后重新部署',
  }));
};
