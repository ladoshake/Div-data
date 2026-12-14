/* ============================================================
 * AI 配置读取（本地 server.mjs 与 Vercel Serverless 共用）
 * ------------------------------------------------------------
 * 优先级：环境变量 > 本地 config.js
 *   - Vercel 部署：在 Project Settings → Environment Variables 设置
 *     AI_BASE_URL / AI_API_KEY / AI_MODEL（可选 AI_TIMEOUT）
 *   - 本地运行：填写 config.js（已被 gitignore，不会提交）
 * 同时兼容 FOOLI 项目使用的变量名。
 * ============================================================ */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function readLocalConfig() {
  const file = path.join(__dirname, 'config.js');
  if (!fs.existsSync(file)) return {};
  try {
    const sandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox);
    return sandbox.window.AI_CONFIG || {};
  } catch {
    return {};
  }
}

function pick(envNames, fallback) {
  for (const name of envNames) {
    const v = process.env[name];
    if (v && String(v).trim()) return String(v).trim();
  }
  return fallback ? String(fallback).trim() : '';
}

function getAiConfig() {
  const local = readLocalConfig();
  const baseUrl = pick(['AI_BASE_URL', 'COZE_INTEGRATION_MODEL_BASE_URL'], local.baseUrl);
  const apiKey = pick(['AI_API_KEY', 'COZE_WORKLOAD_IDENTITY_API_KEY'], local.apiKey);
  const model = pick(['AI_MODEL'], local.model);
  const timeout = Number(pick(['AI_TIMEOUT'], local.timeout ? String(local.timeout) : '')) || 120000;
  return { baseUrl, apiKey, model, timeout };
}

module.exports = { getAiConfig };
