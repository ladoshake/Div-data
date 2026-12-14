/* ============================================================
 * AI 配置读取（本地 server.mjs 与 Vercel Serverless 共用）
 * ------------------------------------------------------------
 * 主力：豆包视觉模型（Coze 集成网关）
 * 备用：智谱视觉模型（GLM-4.1V-Thinking-Flash）
 *
 * 优先级：环境变量 > 本地 config.js > 内置默认地址/模型
 *   - Vercel：AI_API_KEY、ZHIPU_API_KEY（其余有默认值）
 *   - 本地：config.js（已被 gitignore，不会提交）
 * 也兼容 FOOLI 的 COZE_* 变量名。
 * ============================================================ */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const DEFAULT = {
  primary: {
    id: 'doubao', label: '豆包（主）',
    baseUrl: 'https://integration.coze.cn/api/v3',
    model: 'doubao-seed-2-0-mini-260215',
  },
  fallback: {
    id: 'zhipu', label: '智谱（备）',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4.1v-thinking-flash',
  },
};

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

function pick(names, fallback) {
  for (const name of names) {
    const v = process.env[name];
    if (v && String(v).trim()) return String(v).trim();
  }
  return fallback == null ? '' : String(fallback).trim();
}

const ENV_KEYS = {
  primary: {
    baseUrl: ['AI_BASE_URL', 'COZE_INTEGRATION_MODEL_BASE_URL'],
    apiKey: ['AI_API_KEY', 'COZE_WORKLOAD_IDENTITY_API_KEY'],
    model: ['AI_MODEL'],
  },
  fallback: {
    baseUrl: ['ZHIPU_BASE_URL', 'GLM_BASE_URL'],
    apiKey: ['ZHIPU_API_KEY', 'GLM_API_KEY', 'ZHIPUAI_API_KEY'],
    model: ['ZHIPU_MODEL', 'GLM_MODEL'],
  },
};

function buildProvider(role, spec, timeout) {
  const d = DEFAULT[role];
  const env = ENV_KEYS[role];
  return {
    id: spec.id || d.id,
    label: spec.label || d.label,
    role,
    baseUrl: pick(env.baseUrl, spec.baseUrl || d.baseUrl),
    apiKey: pick(env.apiKey, spec.apiKey || ''),
    model: pick(env.model, spec.model || d.model),
    // 单个模型最长 30s：Vercel 函数整体上限 60s，留出时间给备用模型重试
    timeout: Number(spec.timeout || timeout || 30000) || 30000,
  };
}

function getProviders() {
  const raw = readLocalConfig();
  let primary = raw.primary || {};
  let fallback = raw.fallback || {};
  if (Array.isArray(raw.providers)) {
    primary = raw.providers[0] || primary;
    fallback = raw.providers[1] || fallback;
  }
  // 兼容旧版扁平配置：{ baseUrl, apiKey, model } 视为主力
  if (!raw.primary && !Array.isArray(raw.providers) && (raw.baseUrl || raw.apiKey || raw.model)) {
    primary = { baseUrl: raw.baseUrl, apiKey: raw.apiKey, model: raw.model };
  }
  const timeout = Number(pick(['AI_TIMEOUT'], raw.timeout ? String(raw.timeout) : '')) || 30000;
  return [buildProvider('primary', primary, timeout), buildProvider('fallback', fallback, timeout)];
}

function isConfigured(p) {
  return Boolean(p && p.baseUrl && p.apiKey && p.model && p.apiKey !== 'YOUR_API_KEY_HERE');
}

module.exports = { getProviders, isConfigured };
