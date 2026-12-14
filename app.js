/* ============================================================
 * 股息收益统计工具 — 本地纯前端逻辑
 * 数据只保存在浏览器 localStorage，不上传服务器
 * ============================================================ */

const STORE_KEY = 'dividend-stats-records-v1';
const KEY_KEY = 'dividend-stats-keywords-v1';
const SORT_KEY = 'dividend-stats-sort-v1';
const DEFAULT_KEYWORDS = ['股息', '红利', '分红', '派息', '派现', '除息', '现金分红', '股息红利', 'dividend', 'cash dividend'];
const SORT_FIELDS = ['date', 'name', 'code', 'broker', 'amount', 'source'];
const DEFAULT_SORT = { field: 'date', dir: 'desc' };
const SRC_LABEL = { excel: 'Excel', ai: 'AI 识别', manual: '手动' };

// 常见券商名：Excel/截图里没有独立券商列时，从摘要、文件名中兜底推断
const BROKER_NAMES = [
  '华泰证券', '中信证券', '国泰君安', '国泰海通', '招商证券', '广发证券', '中国银河', '银河证券',
  '国信证券', '中信建投', '申万宏源', '海通证券', '中金财富', '中金公司', '东方财富', '东方证券',
  '兴业证券', '光大证券', '平安证券', '方正证券', '长江证券', '浙商证券', '国金证券', '东吴证券',
  '中泰证券', '华西证券', '东北证券', '财通证券', '国元证券', '华安证券', '山西证券', '西部证券',
  '南京证券', '中原证券', '湘财证券', '国盛证券', '开源证券', '民生证券', '华福证券', '华鑫证券',
  '富途证券', '老虎证券', '盈透证券', '华盛证券', '雪盈证券', '中银国际', '招商永隆', '汇丰银行',
];

function loadSort() {
  const s = load(SORT_KEY, null);
  return s && SORT_FIELDS.includes(s.field) && (s.dir === 'asc' || s.dir === 'desc')
    ? { field: s.field, dir: s.dir }
    : { ...DEFAULT_SORT };
}

const state = {
  records: load(STORE_KEY, []),
  keywords: load(KEY_KEY, DEFAULT_KEYWORDS),
  sort: loadSort(),
  view: 'year',
  selectedYear: null,
  chart: null,
};

/* ---------------- 基础工具 ---------------- */
function load(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; }
  catch { return fallback; }
}
function save() {
  localStorage.setItem(STORE_KEY, JSON.stringify(state.records));
  localStorage.setItem(KEY_KEY, JSON.stringify(state.keywords));
  localStorage.setItem(SORT_KEY, JSON.stringify(state.sort));
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function pad(n) { return String(n).padStart(2, '0'); }
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function money(n) {
  const v = Number(n) || 0;
  return '¥' + v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2800);
}
function inferYear() {
  if (state.records.length) {
    return Math.max(...state.records.map(r => parseInt(String(r.date).slice(0, 4))).filter(Boolean));
  }
  return new Date().getFullYear();
}

/* ---------------- 日期 / 金额解析 ---------------- */
function parseDate(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !isNaN(v)) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  if (typeof v === 'number') {
    if (v >= 20000 && v <= 80000 && window.XLSX) {
      const d = XLSX.SSF.parse_date_code(v);
      if (d) return `${d.y}-${pad(d.m)}-${pad(d.d)}`;
    }
    return null;
  }
  const s = String(v).trim();
  let m = s.match(/(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/(20\d{2})(\d{2})(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?/);
  if (m) return `${inferYear()}-${pad(m[1])}-${pad(m[2])}`;
  return null;
}
function parseAmount(v) {
  if (typeof v === 'number') return isFinite(v) ? Math.abs(v) : null;
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[¥￥\s]/g, '').replace(/,/g, '');
  if (!/\d/.test(s)) return null;
  const m = s.match(/-?\d+(\.\d+)?/);
  return m ? Math.abs(parseFloat(m[0])) : null;
}
function isDividendText(text) {
  const t = String(text ?? '').toLowerCase();
  if (/非股息|非分红|不是股息/.test(t)) return false;
  return state.keywords.some(k => k && t.includes(String(k).toLowerCase()));
}
function isNegativeAmountCell(v) {
  return /^\s*[-−(（]\s*[¥￥]?\d/.test(String(v ?? ''));
}

/* ---------------- Excel / CSV 解析 ---------------- */
// 顺序有讲究：broker/code 先于 name，避免「证券公司」「证券代码」被宽泛的 name 提示词抢占
const HINTS = {
  date: ['日期', '时间', '交易日', '成交日', 'date', 'time'],
  amount: ['金额', '收入', '发生额', '入账', 'amount', 'income', '金额(元)', '收入金额'],
  broker: ['券商', '证券公司', '经纪商', '营业部', '开户券商', 'broker', 'brokerage'],
  code: ['代码', '证券代码', '股票代码', 'code', 'symbol'],
  name: ['名称', '摘要', '说明', '备注', '项目', '证券', '股票', 'name', 'desc', 'memo', 'remark'],
};
function detectHeader(row) {
  const cells = row.map(c => String(c ?? '').trim().toLowerCase());
  const map = {};
  const used = new Set();
  let score = 0;
  for (const [key, hints] of Object.entries(HINTS)) {
    const idx = cells.findIndex((c, i) => !used.has(i) && hints.some(h => c.includes(h)));
    if (idx >= 0) { map[key] = idx; used.add(idx); score++; }
  }
  return score >= 2 ? map : null;
}
function guessBroker(text) {
  const s = String(text ?? '');
  return BROKER_NAMES.find(n => s.includes(n)) || '';
}
// 无表头 / 名称列为空时的兜底：从行文本里挑一段像证券名称的词
// （原实现引用了未定义的 cleanName，会在这类表格上抛 ReferenceError）
function cleanName(text) {
  const words = String(text ?? '').match(/[\u4e00-\u9fa5A-Za-z][\u4e00-\u9fa5A-Za-z·]{1,19}/g) || [];
  const skip = /^(股息|红利|分红|派息|派现|现金|收入|入账|发生额|金额|日期|合计|非)/;
  const hit = words.find(w => !skip.test(w) && !state.keywords.some(k => w.toLowerCase() === String(k).toLowerCase()));
  return hit ? hit.slice(0, 60) : '';
}
function findDateInRow(row) {
  for (const c of row) { const d = parseDate(c); if (d) return d; }
  return null;
}
function findAmountInRow(row, map) {
  const cands = [];
  row.forEach((c, i) => {
    if (map && map.date === i) return;
    const raw = String(c ?? '').trim();
    if (isNegativeAmountCell(raw)) return;
    if (/^\d{4}[-/.年]/.test(raw) || /^\d{6}$/.test(raw)) return;
    if (parseDate(raw)) return;
    const n = parseAmount(raw);
    if (n === null) return;
    if (n >= 1900 && n <= 2100 && Number.isInteger(n)) return; // 年份
    cands.push(n);
  });
  return cands.length ? Math.max(...cands) : null;
}
function rowToRecord(row, map, fileName) {
  const text = row.map(c => String(c ?? '')).join(' ');
  if (!isDividendText(text)) return null;
  const date = (map && map.date != null ? parseDate(row[map.date]) : null) || findDateInRow(row);
  if (!date) return null;
  let amount = map && map.amount != null ? parseAmount(row[map.amount]) : null;
  if (map && map.amount != null && isNegativeAmountCell(row[map.amount])) return null; // 支出不是股息收入
  if (!amount) amount = findAmountInRow(row, map);
  if (!amount || amount <= 0) return null;
  const name = (map && map.name != null ? String(row[map.name] ?? '').trim() : '') || cleanName(text) || '股息收入';
  const code = map && map.code != null ? String(row[map.code] ?? '').trim() : '';
  const broker = (map && map.broker != null ? String(row[map.broker] ?? '').trim() : '')
    || guessBroker(text) || guessBroker(fileName);
  return {
    id: uid(), date, name: name.slice(0, 60), code,
    broker: broker.slice(0, 40),
    amount: Math.round(amount * 100) / 100, source: 'excel', raw: text.slice(0, 200),
  };
}
function parseWorkbook(data, fileName) {
  const wb = XLSX.read(data, { type: 'array', cellDates: true });
  const found = [];
  wb.SheetNames.forEach(sheet => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, defval: '', blankrows: false });
    let map = null;
    rows.forEach((row, idx) => {
      if (!map) { const h = detectHeader(row); if (h) { map = h; return; } }
      const rec = rowToRecord(row, map, `${fileName || ''} ${sheet}`);
      if (rec) found.push(rec);
    });
  });
  return found;
}

/* ---------------- AI 视觉识别 ---------------- */
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(file);
  });
}
function mimeOf(dataUrl, fallback) {
  const m = String(dataUrl).match(/^data:([^;]+);base64,/);
  return m ? m[1] : (fallback || 'image/png');
}
function splitDataUrl(dataUrl) {
  const i = String(dataUrl).indexOf(',');
  return i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
}
function buildVisionPrompt() {
  // lines 字段要求模型先逐行转录原文，实测能避免智谱漏掉截图底部 / 跨年份的记录
  return `你是一名财务数据识别助手。请从上到下逐行扫描这张资金流水/交易记录截图，不要遗漏任何一行（包括最底部一行、不同年份的行）。

第一步：在 lines 数组里按顺序列出截图每一行的原文（字符串即可，含需要忽略的行），用于逐行核对。
第二步：只把「股息、红利、分红、派息、派现」类现金收入行放进 records，忽略消费、转账、买入、卖出等非股息交易，也忽略股息税扣减。

records 每条输出：date（YYYY-MM-DD，按截图真实年份，跨年份记录也要保留）、name（股票名称或摘要）、code（股票代码，没有就留空字符串）、broker（券商 / APP / 交易账户所属机构，例如「华泰证券」「富途证券」；截图里没出现就留空字符串，不要编造）、amount（到账金额，纯数字，单位元，取正数）。
若原图只有月日、没有年份，年份用 ${inferYear()}；若某条记录无法确定金额，跳过它。

严格只输出一个 JSON 对象，不要任何解释文字、不要 Markdown 代码块：
{"lines":["第一行原文","第二行原文"],"records":[{"date":"2026-04-15","name":"贵州茅台","code":"600519","broker":"华泰证券","amount":1880.00}]}
如果图中没有任何股息记录，返回 {"lines":[...],"records":[]}。`;
}
// 豆包返回 {"records":[...]}；智谱可能返回裸数组 [...]，且可能包在 ```json 代码块里
function extractRecords(text) {
  if (!text) return [];
  let s = String(text).trim()
    .replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const tryParse = v => {
    try {
      const j = JSON.parse(v);
      if (Array.isArray(j)) return j;
      if (j && Array.isArray(j.records)) return j.records;
    } catch { /* ignore */ }
    return null;
  };
  let r = tryParse(s);
  if (r) return r;
  const os = s.indexOf('{'), oe = s.lastIndexOf('}');
  const as = s.indexOf('['), ae = s.lastIndexOf(']');
  if (os >= 0 && oe > os) { r = tryParse(s.slice(os, oe + 1)); if (r) return r; }
  if (as >= 0 && ae > as) { r = tryParse(s.slice(as, ae + 1)); if (r) return r; }
  const m = s.match(/"records"\s*:\s*(\[[\s\S]*\])/);
  if (m) { r = tryParse(m[1]); if (r) return r; }
  return [];
}
// 兼容两种响应：普通 JSON（choices[0].message.content）与 SSE 流（data: {...} 分片）
function parseModelResponse(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return { content: '', error: '模型返回为空' };
  if (/^data:/m.test(text)) {
    let content = '';
    let error = '';
    text.split(/\r?\n/).forEach(line => {
      const l = line.trim();
      if (!l.startsWith('data:')) return;
      const payload = l.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      try {
        const j = JSON.parse(payload);
        if (j.error) { error = j.error.message || '模型返回错误'; return; }
        const choice = j.choices && j.choices[0];
        const delta = choice && choice.delta;
        if (delta && typeof delta.content === 'string') content += delta.content;
      } catch { /* 忽略无法解析的分片 */ }
    });
    return { content, error };
  }
  try {
    const j = JSON.parse(text);
    if (j.error) return { content: '', error: j.error.message || '模型返回错误' };
    const c = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    return { content: typeof c === 'string' ? c : JSON.stringify(c || ''), error: '' };
  } catch {
    return { content: '', error: '模型响应解析失败' };
  }
}
function aiItemsToRecords(items) {
  const out = [];
  (items || []).forEach(it => {
    if (!it || typeof it !== 'object') return;
    const date = parseDate(it.date);
    const amount = parseAmount(it.amount);
    if (!date || !amount || amount <= 0) return;
    const name = String(it.name || '股息收入').trim().slice(0, 60);
    const code = String(it.code || '').trim();
    const broker = (String(it.broker || '').trim() || guessBroker(`${it.name || ''} ${it.broker || ''}`)).slice(0, 40);
    out.push({
      id: uid(), date, name, code, broker,
      amount: Math.round(amount * 100) / 100,
      source: 'ai', raw: `AI: ${name} ${amount}`,
    });
  });
  return out;
}
async function recognizeImage(file) {
  const wrap = document.getElementById('progressWrap');
  const fill = document.getElementById('progressFill');
  const label = document.getElementById('progressText');
  wrap.hidden = false;
  const setProgress = (pct, text) => {
    fill.style.width = Math.round(pct * 100) + '%';
    label.textContent = text;
  };
  const done = () => setTimeout(() => { wrap.hidden = true; fill.style.width = '0%'; }, 400);
  // 密钥只在服务端；前端只请求同源 /api/ai/recognize，由服务端完成豆包主 → 智谱备降级
  try {
    setProgress(0.12, '正在读取图片…');
    const dataUrl = await fileToDataUrl(file);
    setProgress(0.35, 'AI 识别中（豆包主 / 智谱备）…');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    const prompt = buildVisionPrompt();
    let rawText = '';
    let providerLabel = 'AI 识别';
    let upstreamError = '';
    try {
      const pr = await fetch('/api/ai/recognize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageData: dataUrl, prompt }),
        signal: controller.signal,
      });
      const text = await pr.text();
      let j = null;
      try { j = JSON.parse(text); } catch { /* ignore */ }
      if (j && j.error) upstreamError = j.error;
      else if (j && typeof j.body === 'string') {
        rawText = j.body;
        providerLabel = j.label || (j.provider === 'zhipu' ? '智谱（备）' : '豆包（主）');
      } else if (!pr.ok) {
        upstreamError = `识别接口返回 ${pr.status}${text ? '：' + text.slice(0, 120) : ''}`;
      } else {
        upstreamError = '识别接口返回数据异常';
      }
    } finally { clearTimeout(timer); }
    if (upstreamError) throw new Error(upstreamError);
    setProgress(0.85, '解析识别结果…');
    const { content, error } = parseModelResponse(rawText);
    if (error) throw new Error(error);
    const recs = aiItemsToRecords(extractRecords(content));
    setProgress(1, '识别完成');
    addRecords(recs, providerLabel);
    if (!recs.length) toast('AI 识别完成，但未发现股息记录；可检查图片或手动添加');
  } catch (err) {
    console.error(err);
    let msg = err?.name === 'AbortError' ? '识别超时，请稍后重试' : (err?.message || String(err));
    if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) {
      msg = '无法连接识别接口。本地请运行 node server.mjs 后访问 http://127.0.0.1:8788；线上请检查 /api/ai/recognize 是否部署成功';
    }
    toast('AI 识别失败：' + msg);
  } finally { done(); }
}

/* ---------------- 数据操作 ---------------- */
function addRecords(recs, label) {
  if (!recs || !recs.length) { toast('未识别到符合条件的股息记录'); return; }
  const seen = new Set(state.records.map(r => `${r.date}|${r.name}|${r.amount}`));
  const fresh = recs.filter(r => {
    const k = `${r.date}|${r.name}|${r.amount}`;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
  if (!fresh.length) { toast('识别到的记录已全部存在，已自动去重'); return; }
  state.records.push(...fresh);
  state.records.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  save(); render();
  toast(`${label}：新增 ${fresh.length} 条股息记录${recs.length > fresh.length ? `（去重 ${recs.length - fresh.length} 条）` : ''}`);
}

/* ---------------- 汇总 / 图表 ---------------- */
function getChartData() {
  if (state.view === 'year') {
    const map = {};
    state.records.forEach(r => {
      const y = String(r.date).slice(0, 4);
      map[y] = (map[y] || 0) + (Number(r.amount) || 0);
    });
    const years = Object.keys(map).sort();
    return { labels: years.map(y => y + '年'), values: years.map(y => Math.round(map[y] * 100) / 100) };
  }
  const year = state.selectedYear || String(new Date().getFullYear());
  const map = Array(12).fill(0);
  state.records.forEach(r => {
    if (String(r.date).startsWith(year)) {
      const m = parseInt(String(r.date).slice(5, 7), 10);
      if (m >= 1 && m <= 12) map[m - 1] += Number(r.amount) || 0;
    }
  });
  return { labels: Array.from({ length: 12 }, (_, i) => (i + 1) + '月'), values: map.map(v => Math.round(v * 100) / 100) };
}
function renderSummary() {
  const now = new Date();
  const total = state.records.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const y = String(now.getFullYear());
  const ym = y + '-' + pad(now.getMonth() + 1);
  const yearTotal = state.records.filter(r => String(r.date).startsWith(y)).reduce((s, r) => s + Number(r.amount || 0), 0);
  const monthTotal = state.records.filter(r => String(r.date).startsWith(ym)).reduce((s, r) => s + Number(r.amount || 0), 0);
  document.getElementById('statTotal').textContent = money(total);
  document.getElementById('statYear').textContent = money(yearTotal);
  document.getElementById('statMonth').textContent = money(monthTotal);
  document.getElementById('statCount').textContent = String(state.records.length);
  document.getElementById('statYearSub').textContent = y + ' 年累计';
  document.getElementById('statMonthSub').textContent = ym + ' 累计';
  document.getElementById('statTotalSub').textContent = state.records.length ? `${state.records.length} 条记录` : '暂无记录';
}
function renderYears() {
  const sel = document.getElementById('yearSelect');
  const years = [...new Set(state.records.map(r => String(r.date).slice(0, 4)))].sort().reverse();
  if (!years.length) years.push(String(new Date().getFullYear()));
  sel.innerHTML = years.map(y => `<option value="${y}">${y} 年</option>`).join('');
  if (!years.includes(state.selectedYear)) state.selectedYear = years[0];
  sel.value = state.selectedYear;
  sel.hidden = state.view !== 'month';
}
/* ---------------- 柱顶金额标签 ---------------- */
// 不引入额外插件依赖：用 Chart.js 4 的自定义 plugin 直接绘制
function compactMoney(v) {
  const n = Number(v) || 0;
  if (n >= 10000) return '¥' + (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return '¥' + n.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
const barValueLabelsPlugin = {
  id: 'barValueLabels',
  afterDatasetsDraw(chart) {
    const meta = chart.getDatasetMeta(0);
    if (!meta || !meta.data || !meta.data.length) return;
    const ctx = chart.ctx;
    const values = chart.data.datasets[0].data;
    ctx.save();
    ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#c94045';
    meta.data.forEach((bar, i) => {
      const v = Number(values[i]) || 0;
      if (v <= 0) return; // 零值月份不绘制，避免 12 个月全是 ¥0 的噪音
      ctx.fillText(compactMoney(v), bar.x, bar.y - 6);
    });
    ctx.restore();
  },
};
function renderChart() {
  const { labels, values } = getChartData();
  document.getElementById('chartSubtitle').textContent = state.view === 'year'
    ? '按年汇总 · 每年股息总额'
    : `${state.selectedYear || new Date().getFullYear()} 年 · 每月股息总额`;
  const ctx = document.getElementById('dividendChart').getContext('2d');
  const dataset = {
    label: '股息收益',
    data: values,
    backgroundColor: 'rgba(229, 72, 77, 0.82)',
    hoverBackgroundColor: '#d93a40',
    borderRadius: 8,
    borderSkipped: false,
    maxBarThickness: 54,
  };
  const options = {
    responsive: true, maintainAspectRatio: false,
    layout: { padding: { top: 22 } }, // 给柱顶金额留出绘制空间
    plugins: {
      legend: { display: false },
      tooltip: { callbacks: { label: c => ' 股息 ' + money(c.parsed.y) } },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: '#6b7280', font: { size: 12 } } },
      y: {
        beginAtZero: true,
        grace: '12%', // 最高柱不顶到画布上沿，金额标签落在绘图区内
        grid: { color: 'rgba(0,0,0,.055)' },
        ticks: { color: '#9aa0aa', font: { size: 11 }, callback: v => '¥' + (v >= 10000 ? (v / 10000).toFixed(1) + '万' : v) },
      },
    },
  };
  if (state.chart) {
    state.chart.data.labels = labels;
    state.chart.data.datasets[0].data = values;
    state.chart.update();
  } else {
    state.chart = new Chart(ctx, { type: 'bar', data: { labels, datasets: [dataset] }, options, plugins: [barValueLabelsPlugin] });
  }
}
/* ---------------- 明细表排序 ---------------- */
// 只排序「视图」，不改 state.records 的底层顺序：导入 / 编辑后仍按当前排序展示
function sortValue(rec, field) {
  if (field === 'amount') return Number(rec.amount) || 0;
  if (field === 'source') return SRC_LABEL[rec.source] || '手动';
  return String(rec[field] ?? '').trim();
}
function sortedRecords() {
  const { field, dir } = state.sort;
  const mul = dir === 'asc' ? 1 : -1;
  return state.records
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const av = sortValue(a.r, field), bv = sortValue(b.r, field);
      const aEmpty = field !== 'amount' && av === '';
      const bEmpty = field !== 'amount' && bv === '';
      if (aEmpty !== bEmpty) return aEmpty ? 1 : -1; // 空值恒排末尾，不随升降序翻转
      let cmp;
      if (field === 'amount') cmp = av - bv;
      else cmp = String(av).localeCompare(String(bv), 'zh-CN', { numeric: true });
      return cmp ? cmp * mul : a.i - b.i; // 同值保持原有顺序，避免行跳动
    })
    .map(x => x.r);
}
function setSort(field) {
  if (!SORT_FIELDS.includes(field)) return;
  if (state.sort.field === field) {
    state.sort = { field, dir: state.sort.dir === 'asc' ? 'desc' : 'asc' };
  } else {
    // 日期 / 金额默认从大到小，文本列默认从小到大
    state.sort = { field, dir: (field === 'date' || field === 'amount') ? 'desc' : 'asc' };
  }
  save(); renderTable();
}
function renderSortIndicators() {
  document.querySelectorAll('#recordHead th[data-sort]').forEach(th => {
    const active = state.sort.field === th.dataset.sort;
    th.classList.toggle('sort-active', active);
    th.setAttribute('aria-sort', active ? (state.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none');
    // 全表统一使用单个 ▲ / ▼，不出现双箭头混用
    th.querySelector('.sort-arrow').textContent = active && state.sort.dir === 'desc' ? '▼' : '▲';
  });
}
function renderTable() {
  const body = document.getElementById('recordBody');
  const empty = document.getElementById('emptyState');
  empty.style.display = state.records.length ? 'none' : 'block';
  body.innerHTML = sortedRecords().map(r => `
    <tr data-id="${esc(r.id)}">
      <td><input class="cell-input" data-field="date" type="date" value="${esc(r.date)}" /></td>
      <td><input class="cell-input" data-field="name" value="${esc(r.name)}" /></td>
      <td><input class="cell-input" data-field="code" value="${esc(r.code)}" /></td>
      <td><input class="cell-input" data-field="broker" value="${esc(r.broker ?? '')}" placeholder="—" /></td>
      <td><input class="cell-input amount-input amount-cell" data-field="amount" type="number" step="0.01" value="${esc(r.amount)}" /></td>
      <td><span class="source-tag">${SRC_LABEL[r.source] || '手动'}</span></td>
      <td><button class="del-btn" title="删除" type="button">✕</button></td>
    </tr>`).join('');
  renderSortIndicators();
}
function render() { renderSummary(); renderYears(); renderChart(); renderTable(); }

/* ---------------- 事件绑定 ---------------- */
function bindDrop(cardId, inputId, handler) {
  const card = document.getElementById(cardId);
  const input = document.getElementById(inputId);
  card.addEventListener('click', () => input.click());
  input.addEventListener('change', () => { if (input.files[0]) handler(input.files[0]); input.value = ''; });
  ['dragenter', 'dragover'].forEach(ev => card.addEventListener(ev, e => { e.preventDefault(); card.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach(ev => card.addEventListener(ev, e => { e.preventDefault(); card.classList.remove('dragover'); }));
  card.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) handler(f); });
}
async function handleExcel(file) {
  try {
    const buf = await file.arrayBuffer();
    const recs = parseWorkbook(buf, file.name);
    addRecords(recs, 'Excel 导入');
  } catch (err) { console.error(err); toast('表格解析失败：' + (err.message || err)); }
}

document.addEventListener('DOMContentLoaded', () => {
  bindDrop('excelDrop', 'excelInput', handleExcel);
  bindDrop('aiDrop', 'aiInput', recognizeImage);

  document.getElementById('keywordInput').value = state.keywords.join(',');
  document.getElementById('keywordSave').addEventListener('click', () => {
    const k = document.getElementById('keywordInput').value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
    if (!k.length) { toast('请至少填写一个关键词'); return; }
    state.keywords = k; save(); toast(`已保存 ${k.length} 个关键词`);
  });

  document.getElementById('viewToggle').addEventListener('click', e => {
    const btn = e.target.closest('button[data-view]');
    if (!btn) return;
    state.view = btn.dataset.view;
    document.querySelectorAll('#viewToggle button').forEach(b => b.classList.toggle('active', b === btn));
    renderYears(); renderChart();
  });
  document.getElementById('yearSelect').addEventListener('change', e => {
    state.selectedYear = e.target.value; renderChart();
  });

  document.getElementById('recordHead').addEventListener('click', e => {
    const th = e.target.closest('th[data-sort]');
    if (th) setSort(th.dataset.sort);
  });

  const body = document.getElementById('recordBody');
  body.addEventListener('change', e => {
    const input = e.target.closest('input[data-field]');
    if (!input) return;
    const tr = input.closest('tr');
    const rec = state.records.find(r => r.id === tr.dataset.id);
    if (!rec) return;
    const field = input.dataset.field;
    let value = input.value;
    if (field === 'amount') value = Math.abs(parseFloat(value) || 0);
    if (field === 'date' && !value) value = rec.date;
    rec[field] = field === 'amount' ? Math.round(value * 100) / 100 : value;
    save(); renderSummary(); renderYears(); renderChart();
    // 编辑的正是当前排序列时，重排以保证顺序与列值一致
    if (state.sort.field === field) renderTable();
  });
  body.addEventListener('click', e => {
    const btn = e.target.closest('.del-btn');
    if (!btn) return;
    const id = btn.closest('tr').dataset.id;
    state.records = state.records.filter(r => r.id !== id);
    save(); render(); toast('已删除 1 条记录');
  });

  document.getElementById('addBtn').addEventListener('click', () => {
    const rec = { id: uid(), date: new Date().toISOString().slice(0, 10), name: '股息收入', code: '', broker: '', amount: 0, source: 'manual', raw: '' };
    state.records.unshift(rec); save(); render();
    const first = document.querySelector(`tr[data-id="${rec.id}"] input[data-field="name"]`);
    if (first) { first.focus(); first.select(); }
  });

  document.getElementById('exportBtn').addEventListener('click', () => {
    if (!state.records.length) { toast('暂无数据可导出'); return; }
    const rows = [['日期', '名称/摘要', '代码', '券商', '金额(元)', '来源'],
      ...state.records.map(r => [r.date, r.name, r.code, r.broker || '', r.amount, SRC_LABEL[r.source] || '手动'])];
    const csv = '\uFEFF' + rows.map(row => row.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = '股息收益明细.csv'; a.click();
    URL.revokeObjectURL(url); toast('已导出 CSV');
  });

  document.getElementById('clearBtn').addEventListener('click', () => {
    if (!state.records.length) { toast('数据已是空的'); return; }
    if (!confirm('确定清空全部股息记录？此操作不可撤销。')) return;
    state.records = []; save(); render(); toast('已清空全部记录');
  });

  document.getElementById('sampleBtn').addEventListener('click', () => {
    const y = new Date().getFullYear();
    const brokers = ['华泰证券', '中信证券', '国泰君安', '招商证券', '东方财富', '富途证券'];
    const s = [
      [y, 1, '贵州茅台', '600519', 2380.5], [y, 2, '中国神华', '601088', 1560],
      [y, 3, '工商银行', '601398', 892.4], [y, 3, '长江电力', '600900', 1245.6],
      [y - 1, 4, '中国银行', '601988', 730.2], [y - 1, 5, '招商银行', '600036', 1120],
      [y - 1, 6, '格力电器', '000651', 680.8], [y - 1, 7, '美的集团', '000333', 950.3],
      [y - 2, 8, '中国平安', '601318', 1340.7], [y - 2, 9, '伊利股份', '600887', 560.9],
      [y - 2, 10, '双汇发展', '000895', 420.5], [y - 2, 11, '大秦铁路', '601006', 780],
    ];
    const recs = s.map(([yy, mm, name, code, amount], i) => ({
      id: uid(), date: `${yy}-${pad(mm)}-15`, name, code,
      broker: brokers[i % brokers.length], amount, source: 'manual', raw: '示例数据',
    }));
    addRecords(recs, '示例数据');
  });

  render();
});
