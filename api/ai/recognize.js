/* ============================================================
 * Vercel Serverless Function：/api/ai/recognize
 * ------------------------------------------------------------
 * 浏览器只把图片发给同源接口，服务端按「豆包主 → 智谱备」调用，
 * 密钥只存在于服务端环境变量中，失败自动降级。
 * ============================================================ */
const { recognize } = require('../../ai-recognize.cjs');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    return;
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    if (!body.imageData) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: '缺少图片数据' }));
      return;
    }
    const result = await recognize({ imageData: body.imageData, prompt: body.prompt });
    // body 原样透传（豆包为 SSE、智谱为普通 JSON），前端统一解析
    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch (err) {
    const msg = err && err.name === 'AbortError' ? '识别超时，请稍后重试' : ((err && err.message) || String(err));
    res.statusCode = /缺少图片数据/.test(msg) ? 400 : 500;
    res.end(JSON.stringify({ error: msg }));
  }
};
