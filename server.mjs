#!/usr/bin/env node
/**
 * 股息收益统计工具 — 本地服务（静态托管 + AI 识别代理）
 *
 * 作用：AI 模型网关（integration.coze.cn）不允许浏览器跨域直连，
 *       FOOLI 是在 Next.js 服务端调用的；本脚本用同样的方式做一层本地代理。
 *
 * 启动：node server.mjs   → 打开 http://127.0.0.1:8788
 * 配置读取 config.js 里的 window.AI_CONFIG，无需重复填写。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8788);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.json': 'application/json; charset=utf-8',
};

function resolveConfigFile() {
  const real = path.join(__dirname, 'config.js');
  if (fs.existsSync(real)) return real;
  return path.join(__dirname, 'config.example.js'); // 未配置时退回模板（占位 Key，不会发起请求）
}
function loadConfig() {
  const code = fs.readFileSync(resolveConfigFile(), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox);
  return sandbox.window.AI_CONFIG || {};
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

  // ---- AI 识别代理 ----
  if (req.method === 'POST' && urlPath === '/api/ai/recognize') {
    try {
      const { imageData, prompt } = JSON.parse(await readBody(req));
      const cfg = loadConfig();
      if (!imageData) throw new Error('缺少图片数据');
      if (!cfg.apiKey || !cfg.baseUrl || !cfg.model) throw new Error('config.js 未配置完整');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), cfg.timeout || 120000);
      let upstream;
      try {
        upstream = await fetch(`${String(cfg.baseUrl).replace(/\/+$/, '')}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
          body: JSON.stringify({
            model: cfg.model,
            temperature: 0,
            messages: [{
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: imageData, detail: 'high' } },
              ],
            }],
          }),
          signal: controller.signal,
        });
      } finally { clearTimeout(timer); }
      const body = await upstream.text();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ status: upstream.status, body }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err?.name === 'AbortError' ? '识别超时' : (err?.message || String(err)) }));
    }
    return;
  }

  // ---- 静态文件 ----
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('Method Not Allowed'); return; }
  let filePath = path.join(__dirname, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(__dirname)) { res.writeHead(403); res.end('Forbidden'); return; }
  // 未创建 config.js 时用模板兜底，避免前端 404 报错
  if (urlPath === '/config.js' && !fs.existsSync(filePath)) {
    filePath = path.join(__dirname, 'config.example.js');
  }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); res.end('Not Found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`股息收益统计工具已启动：http://127.0.0.1:${PORT}`);
});
