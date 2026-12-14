/* ============================================================
 * 服务端识别：豆包主 → 智谱备，自动降级
 * ------------------------------------------------------------
 * 降级触发：网络异常 / 超时 / HTTP 非 2xx / 响应含 error /
 *          返回内容无法解析为股息记录（例如模型停运提示）
 * 密钥只在本模块（服务端）使用，不下发浏览器。
 * ============================================================ */
const { getProviders, isConfigured } = require('./ai-config.cjs');

function extractContent(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return { content: '', error: '模型返回为空' };
  if (/^data:/m.test(text)) {
    let content = '';
    let error = '';
    for (const line of text.split(/\r?\n/)) {
      const l = line.trim();
      if (!l.startsWith('data:')) continue;
      const payload = l.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const j = JSON.parse(payload);
        if (j.error) { error = j.error.message || '模型返回错误'; continue; }
        const choice = j.choices && j.choices[0];
        const delta = choice && choice.delta;
        const message = choice && choice.message;
        if (delta && typeof delta.content === 'string') content += delta.content;
        else if (message && typeof message.content === 'string') content += message.content;
      } catch { /* 忽略无法解析的分片 */ }
    }
    return { content, error };
  }
  try {
    const j = JSON.parse(text);
    if (j.error) return { content: '', error: j.error.message || '模型返回错误' };
    const c = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    let str = '';
    if (typeof c === 'string') str = c;
    else if (Array.isArray(c)) str = c.map(x => (x && x.text) || '').join('');
    else if (c) str = JSON.stringify(c);
    return { content: str, error: '' };
  } catch {
    return { content: '', error: '模型响应解析失败' };
  }
}

// 智谱可能返回 ```json [...] ``` 裸数组，豆包返回 {"records":[...]}
function isUsableBody(body) {
  const { content, error } = extractContent(body);
  if (error || !content.trim()) return false;
  const s = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  return /"records"\s*:/.test(s) || /^\s*\[/.test(s);
}

async function callProvider(p, imageData, prompt) {
  const imageUrl = { url: imageData };
  if (p.role === 'primary') imageUrl.detail = 'high';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), p.timeout);
  try {
    const resp = await fetch(`${p.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.apiKey}` },
      body: JSON.stringify({
        model: p.model,
        temperature: 0,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: imageUrl },
          ],
        }],
      }),
      signal: controller.signal,
    });
    return { status: resp.status, body: await resp.text() };
  } finally {
    clearTimeout(timer);
  }
}

async function recognize({ imageData, prompt }) {
  if (!imageData) throw new Error('缺少图片数据');
  const providers = getProviders().filter(isConfigured);
  if (!providers.length) {
    throw new Error('服务端未配置 AI 识别：请在 Vercel 设置 AI_API_KEY 与 ZHIPU_API_KEY（Production 作用域，设置后重新部署），本地运行请填写 config.js');
  }
  const attempts = [];
  for (const p of providers) {
    try {
      const { status, body } = await callProvider(p, imageData, prompt);
      if (status >= 200 && status < 300 && isUsableBody(body)) {
        return { status, body, provider: p.id, label: p.label, attempts };
      }
      let reason = '';
      try {
        const j = JSON.parse(body);
        reason = (j.error && j.error.message) || j.message || '';
      } catch { /* ignore */ }
      if (!reason) {
        const parsed = extractContent(body);
        reason = parsed.error || (status < 200 || status >= 300 ? `HTTP ${status}` : '返回内容无法解析为股息记录');
      }
      attempts.push({ provider: p.id, label: p.label, status, reason: String(reason).slice(0, 160) });
    } catch (err) {
      attempts.push({
        provider: p.id, label: p.label,
        reason: err && err.name === 'AbortError' ? '请求超时' : String((err && err.message) || err).slice(0, 160),
      });
    }
  }
  const detail = attempts.map(a => `${a.label || a.provider}：${a.reason}`).join('；');
  throw new Error(`主备模型均识别失败（${detail}）`);
}

module.exports = { recognize, extractContent, isUsableBody };
