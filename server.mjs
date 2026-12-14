#!/usr/bin/env node
/**
 * 股息收益统计工具 — 本地服务（静态托管 + AI 识别代理）
 *
 * AI 网关不允许浏览器跨域直连，因此由服务端按「豆包主 → 智谱备」调用。
 * 启动：node server.mjs   → 打开 http://127.0.0.1:8788
 * 配置：config.js（本地）/ AI_API_KEY、ZHIPU_API_KEY（环境变量）
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { recognize } = require('./ai-recognize.cjs');
const statusHandler = require('./api/ai/status.js');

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
// 含密钥的服务端文件绝不通过静态服务暴露
const BLOCKED = /^\/(config\.js|ai-config\.cjs|ai-recognize\.cjs|api\/|vercel\.json)/;

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
function sendJson(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

  // ---- 只读配置自检 ----
  if (req.method === 'GET' && urlPath === '/api/ai/status') {
    statusHandler({ method: 'GET' }, { setHeader() {}, end(body) { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(body); } });
    return;
  }

  // ---- AI 识别代理（豆包主 → 智谱备）----
  if (req.method === 'POST' && urlPath === '/api/ai/recognize') {
    try {
      const { imageData, prompt } = JSON.parse(await readBody(req));
      if (!imageData) { sendJson(res, 400, { error: '缺少图片数据' }); return; }
      const result = await recognize({ imageData, prompt });
      sendJson(res, 200, result);
    } catch (err) {
      const msg = err && err.name === 'AbortError' ? '识别超时' : ((err && err.message) || String(err));
      sendJson(res, /缺少图片数据/.test(msg) ? 400 : 500, { error: msg });
    }
    return;
  }

  // ---- 静态文件 ----
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('Method Not Allowed'); return; }
  if (BLOCKED.test(urlPath)) { res.writeHead(403); res.end('Forbidden'); return; }
  const filePath = path.join(__dirname, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(__dirname)) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); res.end('Not Found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`股息收益统计工具已启动：http://127.0.0.1:${PORT}`);
});
