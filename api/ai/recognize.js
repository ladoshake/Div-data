/* ============================================================
 * Vercel Serverless Function：/api/ai/recognize
 * ------------------------------------------------------------
 * 浏览器只把图片发给同源接口，密钥只存在于服务端环境变量中。
 * 与 FOOLI 一样在服务端调用 OpenAI 兼容的 Chat Completions。
 * ============================================================ */
const { getAiConfig } = require('../../ai-config.cjs');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    return;
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { imageData, prompt } = body;
    if (!imageData) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: '缺少图片数据' }));
      return;
    }
    const cfg = getAiConfig();
    if (!cfg.baseUrl || !cfg.apiKey || !cfg.model || cfg.apiKey === 'YOUR_API_KEY_HERE') {
      res.statusCode = 500;
      res.end(JSON.stringify({
        error: '服务端未配置 AI 识别：请在 Vercel 项目环境变量中设置 AI_BASE_URL / AI_API_KEY / AI_MODEL（本地运行请填写 config.js）',
      }));
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cfg.timeout);
    let upstream;
    try {
      upstream = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0,
          messages: [{
            role: 'user',
            content: [
              { type: 'text', text: prompt || '识别截图中的股息记录，返回 JSON' },
              { type: 'image_url', image_url: { url: imageData, detail: 'high' } },
            ],
          }],
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    const raw = await upstream.text();
    // 不论上游返回普通 JSON 还是 SSE 分片，都原样交给前端解析
    res.statusCode = 200;
    res.end(JSON.stringify({ status: upstream.status, body: raw }));
  } catch (err) {
    res.statusCode = 500;
    res.end(JSON.stringify({
      error: err?.name === 'AbortError' ? '识别超时，请稍后重试' : (err?.message || String(err)),
    }));
  }
};
