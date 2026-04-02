import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { loadConfig } from './config.js';
import { assertApiAuthorized, bindIsLocalOnly } from './auth.js';
import { mergeEnvValues, maskSummary, writeTempEnvFile } from './env-merge.js';
import { tryAcquireRun, releaseRun } from './run-state.js';
import { startRunner } from './runners/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MAX_LOG = 512 * 1024;

const ALLOWED_ARTIFACTS = new Set([
  'newman-report.html',
  'game-launch-1-snapshot.png',
  'game-launch-15-snapshot.png',
  'game-launch-16-snapshot.png',
]);

function configPathFromArgv() {
  const fromEnv = process.env.QUICK_VIS_UI_CONFIG;
  if (fromEnv) return path.resolve(fromEnv);
  const arg = process.argv[2];
  if (arg) return path.resolve(arg);
  return path.resolve(process.cwd(), 'quick-vis-ui.config.json');
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve(null);
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function json(res, status, obj) {
  const b = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(b),
  });
  res.end(b);
}

function text(res, status, msg) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(msg);
}

function getRunner(config, id) {
  return config.runners.find((r) => r.id === id);
}

function envKeysFromTemplate(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const j = JSON.parse(raw);
  if (!Array.isArray(j.values)) return [];
  return j.values.map((v) => v.key).filter(Boolean);
}

function flatValuesFromPostmanEnv(j) {
  const o = {};
  if (Array.isArray(j.values)) {
    for (const v of j.values) {
      if (v.enabled !== false) o[v.key] = v.value;
    }
  }
  return o;
}

const runStore = new Map();

function appendLog(runId, chunk) {
  const r = runStore.get(runId);
  if (!r) return;
  r.log += chunk;
  if (r.log.length > MAX_LOG) {
    r.log = r.log.slice(-MAX_LOG);
  }
}

async function handleRequest(config, req, res) {
  const host = config.server.host;
  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const pathname = url.pathname;
  const method = req.method || 'GET';

  if (method === 'GET' && pathname === '/api/health') {
    return json(res, 200, { ok: true });
  }

  const isApi = pathname.startsWith('/api/');

  if (isApi) {
    try {
      assertApiAuthorized(config, req, host);
    } catch (e) {
      const code = e.statusCode || 500;
      return json(res, code, { error: e.message || String(e) });
    }
  }

  try {
    if (method === 'GET' && pathname === '/api/config') {
      const runners = config.runners.map((r) => ({
        id: r.id,
        label: r.label,
        type: r.type,
        envKeys: r.envTemplateResolved ? envKeysFromTemplate(r.envTemplateResolved) : [],
      }));
      return json(res, 200, { runners });
    }

    const mTpl = /^\/api\/runners\/([^/]+)\/template$/.exec(pathname);
    if (mTpl && method === 'GET') {
      const runner = getRunner(config, mTpl[1]);
      if (!runner?.envTemplateResolved) return json(res, 404, { error: 'runner or template not found' });
      const raw = fs.readFileSync(runner.envTemplateResolved, 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(raw);
    }
    if (mTpl && method === 'PUT') {
      const runner = getRunner(config, mTpl[1]);
      if (!runner?.envTemplateResolved) return json(res, 404, { error: 'runner or template not found' });
      const body = await readBody(req);
      fs.writeFileSync(runner.envTemplateResolved, JSON.stringify(body, null, 2), 'utf8');
      return json(res, 200, { ok: true });
    }

    const mArt = /^\/api\/runners\/([^/]+)\/artifacts\/([^/]+)$/.exec(pathname);
    if (mArt && method === 'GET') {
      const runner = getRunner(config, mArt[1]);
      const name = mArt[2];
      if (!runner?.reportDirResolved) return json(res, 404, { error: 'runner not found' });
      if (!ALLOWED_ARTIFACTS.has(name)) return json(res, 404, { error: 'artifact not allowed' });
      const fp = path.join(runner.reportDirResolved, name);
      const resolved = path.resolve(fp);
      if (!resolved.startsWith(path.resolve(runner.reportDirResolved))) {
        return json(res, 400, { error: 'invalid path' });
      }
      if (!fs.existsSync(resolved)) return json(res, 404, { error: 'not found' });
      const stream = fs.createReadStream(resolved);
      const ctype = name.endsWith('.html') ? 'text/html; charset=utf-8' : 'image/png';
      res.writeHead(200, { 'Content-Type': ctype });
      stream.pipe(res);
      return;
    }

    const mRun = /^\/api\/runners\/([^/]+)\/run$/.exec(pathname);
    if (mRun && method === 'POST') {
      if (!tryAcquireRun()) {
        return json(res, 409, { error: 'A run is already in progress' });
      }
      const runner = getRunner(config, mRun[1]);
      if (!runner) {
        releaseRun();
        return json(res, 404, { error: 'runner not found' });
      }
      const body = (await readBody(req)) || {};
      const overrides = body.values && typeof body.values === 'object' ? body.values : {};

      let template;
      try {
        const raw = fs.readFileSync(runner.envTemplateResolved, 'utf8');
        template = JSON.parse(raw);
      } catch (e) {
        releaseRun();
        return json(res, 500, { error: `template read failed: ${e.message}` });
      }
      const merged = mergeEnvValues(template, overrides);
      const runId = crypto.randomUUID();
      const envPath = writeTempEnvFile(merged, runId);
      const summary = maskSummary(overrides);

      runStore.set(runId, { status: 'running', log: '', exitCode: null, summary });

      const paths = {
        collection: runner.collectionResolved,
        envFile: envPath,
        reportDir: runner.reportDirResolved,
      };

      let child;
      try {
        child = startRunner(config, runner, paths);
      } catch (e) {
        releaseRun();
        runStore.delete(runId);
        return json(res, 500, { error: e.message });
      }

      child.stdout?.on('data', (d) => appendLog(runId, d.toString()));
      child.stderr?.on('data', (d) => appendLog(runId, d.toString()));
      child.on('close', (code) => {
        const rec = runStore.get(runId);
        if (rec) {
          rec.status = 'done';
          rec.exitCode = code;
        }
        releaseRun();
      });
      child.on('error', (err) => {
        appendLog(runId, `\n[spawn error] ${err.message}\n`);
        const rec = runStore.get(runId);
        if (rec) {
          rec.status = 'error';
          rec.exitCode = -1;
        }
        releaseRun();
      });

      return json(res, 200, { runId, summary });
    }

    const mStatus = /^\/api\/runs\/([^/]+)$/.exec(pathname);
    if (mStatus && method === 'GET') {
      const rec = runStore.get(mStatus[1]);
      if (!rec) return json(res, 404, { error: 'run not found' });
      return json(res, 200, {
        status: rec.status,
        exitCode: rec.exitCode,
        log: rec.log,
        summary: rec.summary,
      });
    }
  } catch (e) {
    return json(res, 500, { error: e.message });
  }

  if (method !== 'GET') {
    res.writeHead(405);
    return res.end('Method Not Allowed');
  }

  let rel = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (rel.includes('..')) {
    res.writeHead(400);
    return res.end('Bad path');
  }
  const filePath = path.resolve(PUBLIC_DIR, rel);
  if (!filePath.startsWith(path.resolve(PUBLIC_DIR))) {
    res.writeHead(400);
    return res.end('Bad path');
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404);
    return res.end('Not found');
  }
  const ext = path.extname(filePath);
  const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.ico': 'image/x-icon' };
  res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

function main() {
  const cp = configPathFromArgv();
  let config;
  try {
    config = loadConfig(cp);
  } catch (e) {
    console.error('無法載入設定檔:', cp, e.message);
    process.exit(1);
  }

  if (!bindIsLocalOnly(config.server.host) && !config.server.token) {
    console.error('綁定非 127.0.0.1/::1 時必須設定 server.token 或環境變數 QUICK_VIS_UI_TOKEN');
    process.exit(1);
  }

  const server = http.createServer((req, res) => {
    handleRequest(config, req, res).catch((e) => {
      json(res, 500, { error: e.message });
    });
  });

  server.listen(config.server.port, config.server.host, () => {
    console.log(
      `quick-vis-ui http://${config.server.host}:${config.server.port}  (config: ${config.configPath})`
    );
  });
}

main();
