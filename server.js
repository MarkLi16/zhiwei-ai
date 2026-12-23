// 本地网页服务：表单 → 本地算法排盘 → 分析(LLM或本地规则) → 水墨海报 + 长文解读
// 用法：node server.js   然后浏览器打开 http://localhost:3000
//
// 说明：
// 1) 排盘永远走 calculator/dist/run-chart.js（本地算法），绝不让大模型口算；
// 2) 解读分两层：配置了 llm.config.json 就走大模型，否则用本地规则引擎兜底；
// 3) 生辰只在临时目录处理，请求结束即删除，不落库、不写日志。

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { buildAnalysis, buildReading } = require('./calculator/local-analysis');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const RUN_CHART = path.join(ROOT, 'calculator', 'dist', 'run-chart.js');
const RENDER = path.join(ROOT, 'calculator', 'dist', 'render.js');
const TEMPLATE = path.join(ROOT, 'templates', 'report-zonghe-poster.html');
const PROMPT_POSTER = path.join(ROOT, 'prompts', 'zonghe-poster.md');
const PROMPT_LONG = path.join(ROOT, 'prompts', 'zonghe-yinzheng-prompt.md');
const CONFIG_PATH = path.join(ROOT, 'llm.config.json');

// ---------- LLM 配置（可选） ----------
function loadLLM() {
  try {
    if (!fs.existsSync(CONFIG_PATH)) return null;
    const c = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
    if (!c.apiKey || String(c.apiKey).includes('你的')) return null;
    return c;
  } catch { return null; }
}

async function callLLM(cfg, systemPrompt, userContent) {
  const endpoint = cfg.endpoint || 'https://dashscope.aliyuncs.com/api/v1/services/aigc/text-generation/generation';
  // 兼容 DashScope 原生协议 与 OpenAI 兼容协议
  if (endpoint.includes('dashscope')) {
    const payload = {
      model: cfg.model || 'qwen-plus',
      input: { messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userContent }] },
      parameters: { result_format: 'text', temperature: 0.6 },
    };
    const r = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const j = await r.json();
    const text = (j.output && (j.output.text || (j.output.choices && j.output.choices[0].message.content))) || '';
    if (!text) throw new Error('DashScope 返回异常: ' + JSON.stringify(j).slice(0, 200));
    return text;
  }
  const payload = {
    model: cfg.model || 'gpt-4o-mini',
    messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userContent }],
    temperature: 0.6,
  };
  const r = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = await r.json();
  const text = (j.choices && j.choices[0].message.content) || '';
  if (!text) throw new Error('OpenAI 兼容接口返回异常: ' + JSON.stringify(j).slice(0, 200));
  return text;
}

function extractJson(text) {
  let t = String(text || '').trim();
  t = t.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('模型未返回 JSON');
  return JSON.parse(t.slice(start, end + 1));
}

// ---------- 工具 ----------
function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const cp = spawn(cmd, args, { cwd: opts.cwd || ROOT, env: process.env });
    let out = '', err = '';
    cp.stdout.on('data', (d) => (out += d));
    cp.stderr.on('data', (d) => (err += d));
    cp.on('error', reject);
    cp.on('close', (code) => {
      if (code !== 0) return reject(new Error((err || out || 'exit ' + code).slice(-800)));
      resolve(out);
    });
  });
}

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

// 窄屏适配补丁：原模板是桌面 1080px 布局，嵌在小窗口里会挤成一列一列
const RESPONSIVE_PATCH = `
<style id="responsive-patch">
@media (max-width: 1080px){
  body{padding:14px 10px !important}
  .report{max-width:100% !important;padding:18px 14px !important}
  .header{grid-template-columns:1fr !important;text-align:center !important;gap:10px !important}
  .seal{display:none !important}
  .header-right{justify-items:center !important}
  .title-block h1{font-size:25px !important;letter-spacing:4px !important}
  .title-block .subtitle{font-size:13px !important}
  .top-grid{grid-template-columns:1fr !important;gap:12px !important}
  .core-data{grid-template-columns:repeat(2,1fr) !important;gap:8px !important}
  .charts-grid{grid-template-columns:1fr !important;gap:12px !important}
  .ziwei-grid{height:auto !important;min-height:460px !important}
  .palace{font-size:10.5px !important;padding:5px 6px !important;min-height:106px !important}
  .bazi-pillars{grid-template-columns:repeat(4,1fr) !important}
  .b-gan{font-size:24px !important}
  .row-2col,.two-col,.axes-row,.strengths-block{grid-template-columns:1fr !important}
  .strip-row{grid-template-columns:repeat(5,1fr) !important}
  .timeline-table,.dim-table,.dim-table-wrap{overflow-x:auto !important}
  table{font-size:10.5px !important}
}
</style>
`;

function patchResponsive(html) {
  if (html.includes('responsive-patch')) return html;
  return html.replace('</head>', RESPONSIVE_PATCH + '</head>');
}

// ---------- 主流程 ----------
async function handleReport(body) {
  const input = {
    year: Number(body.year), month: Number(body.month), day: Number(body.day),
    hour: Number(body.hour), minute: body.minute ? Number(body.minute) : 0,
    gender: body.gender === 'female' ? 'female' : 'male',
  };
  if (!(input.year >= 1900 && input.year <= 2100) || !(input.month >= 1 && input.month <= 12) ||
      !(input.day >= 1 && input.day <= 31) || !(input.hour >= 0 && input.hour <= 23)) {
    throw Object.assign(new Error('生辰参数不合法，请检查年月日时'), { status: 400 });
  }

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bazi-'));
  const chartPath = path.join(work, 'chart.json');
  const analysisPath = path.join(work, 'analysis.json');
  const outPath = path.join(work, 'report.html');

  try {
    // 1) 本地算法排盘（注意：参数是 --key=value 等号形式）
    await run('node', [
      RUN_CHART,
      `--year=${input.year}`, `--month=${input.month}`, `--day=${input.day}`,
      `--hour=${input.hour}`, `--minute=${input.minute}`, `--gender=${input.gender}`,
      `--output=${chartPath}`,
    ]);
    const chart = JSON.parse(fs.readFileSync(chartPath, 'utf-8'));
    const currentYear = new Date().getFullYear();

    // 2) 分析层（LLM 优先，失败回落本地规则）
    const cfg = loadLLM();
    let analysis = null, reading = null, source = 'local';
    if (cfg) {
      try {
        const chartText = JSON.stringify(chart, null, 2);
        const posterPrompt = fs.readFileSync(PROMPT_POSTER, 'utf-8');
        const longPrompt = fs.readFileSync(PROMPT_LONG, 'utf-8');
        const posterRaw = await callLLM(cfg, posterPrompt, `【排盘数据】\n${chartText}\n\n严格按要求输出 JSON（以 { 开头）。`);
        analysis = extractJson(posterRaw);
        reading = await callLLM(cfg, longPrompt, `【排盘数据】\n${chartText}\n\n请按要求输出长文解读。`);
        source = 'llm';
      } catch (e) {
        console.error('[LLM 失败，回落本地规则]', e.message);
        analysis = null; reading = null;
      }
    }
    if (!analysis) analysis = buildAnalysis(chart, currentYear);
    if (!reading) reading = buildReading(chart, analysis, currentYear);

    // 3) 渲染海报
    fs.writeFileSync(analysisPath, JSON.stringify(analysis, null, 2), 'utf-8');
    await run('node', [
      RENDER,
      `--chart=${chartPath}`, `--analysis=${analysisPath}`,
      `--template=${TEMPLATE}`, `--output=${outPath}`, `--currentYear=${currentYear}`,
    ]);
    const posterHtml = patchResponsive(fs.readFileSync(outPath, 'utf-8'));

    return { ok: true, chart, analysis, posterHtml, reading, source, currentYear };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(ROOT, 'demo.html'), 'utf-8'));
    }

    if (req.method === 'GET' && url.pathname === '/api/status') {
      const cfg = loadLLM();
      return sendJson(res, 200, { ok: true, llm: cfg ? 'on' : 'off', model: cfg ? cfg.model : null });
    }

    if (req.method === 'POST' && url.pathname === '/api/report') {
      const body = await readBody(req);
      const r = await handleReport(body);
      return sendJson(res, 200, r);
    }

    sendJson(res, 404, { ok: false, msg: '404 Not Found' });
  } catch (e) {
    console.error(e);
    sendJson(res, e.status || 500, { ok: false, msg: e.message || '服务异常' });
  }
});

server.listen(PORT, () => {
  const cfg = loadLLM();
  console.log(`✅ 命盘服务已启动：http://localhost:${PORT}`);
  console.log(`   排盘引擎：本地算法 calculator/dist/run-chart.js`);
  console.log(`   解读模式：${cfg ? '大模型 ' + (cfg.model || '') + ' + 本地兜底' : '本地规则（未配置 llm.config.json）'}`);
});
