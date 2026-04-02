# QUICK_VIS 瀏覽器 UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 AUTOTEST 內新增本機 Web UI，以表單編輯 Postman env、觸發既有 `run-with-screenshot`（Newman + 1/15/16 快照），產出報告與 PNG；支援執行器註冊擴充、模式 A 本機與模式 B 區網 + Bearer 驗證與單一執行鎖。

**Architecture:** Node `http` + 輕量路由（或 Express）單一程序；靜態 SPA 放 `public/`。後端讀 `quick-vis-ui/quick-vis-ui.config.json`，將表單值與 `envTemplate` 合併寫入暫存檔後 `spawn`（`shell: false`）呼叫設定檔內 `runnerDir` 的 `run-with-screenshot.js`。非 loopback 時所有 `/api/*`（除 health）需 `Authorization: Bearer <token>`。

**Tech Stack:** Node 18+、`npm`、可選 `express`（或原生 `http`）、Vanilla JS 前端、內建 `node:test` + `node --test`；既有依賴留在 `runnerDir`（newman、puppeteer）。

**Spec:** `docs/superpowers/specs/2026-03-25-quick-vis-ui-design.md`

---

## File structure（建立時依此分解）

| 路徑 | 職責 |
|------|------|
| `quick-vis-ui/package.json` | scripts: `start`, `test` |
| `quick-vis-ui/quick-vis-ui.config.example.json` | 範例設定（可提交版控） |
| `quick-vis-ui/src/config.js` | 載入／解析設定、路徑 resolve（相對於設定檔目錄） |
| `quick-vis-ui/src/auth.js` | `clientAddressIsLoopback(addr)`、`assertApiAuthorized(config, req, bindHost)`（以 Task 2 程式碼為準） |
| `quick-vis-ui/src/env-merge.js` | Postman env JSON 合併、敏感 key 遮罩、寫暫存檔 |
| `quick-vis-ui/src/run-state.js` | 全域 `tryAcquireRun()` / `releaseRun()`（單一執行） |
| `quick-vis-ui/src/runners/quick-vis-newman.js` | `spawn` `node runnerDir/run-with-screenshot.js` 三參數 |
| `quick-vis-ui/src/runners/command-runner.js` | 白名單 `command` 陣列 `spawn` |
| `quick-vis-ui/src/runners/index.js` | 依 `runner.type` 分派 |
| `quick-vis-ui/src/server.js` | HTTP 伺服器、API、靜態檔 |
| `quick-vis-ui/public/index.html` | SPA 殼 |
| `quick-vis-ui/public/app.js` | 表單、fetch、token 儲存 localStorage |
| `config/env-templates/QUICK_VIS.env.json.example` | Postman env 範本範例（敏感值 placeholder） |
| `reports/.gitkeep` | 預設報告目錄（可加 `.gitignore` 忽略產物） |
| `docs/superpowers/plans/2026-03-25-quick-vis-ui.md` | 本計畫 |

Collection 沿用 repo 根目錄：`QUICK_VIS_API_CHECKING(VENDOR)_V2.postman_collection.json`。

---

### Task 1: `quick-vis-ui` 專案骨架與設定載入

**Files:**
- Create: `quick-vis-ui/package.json`
- Create: `quick-vis-ui/quick-vis-ui.config.example.json`
- Create: `quick-vis-ui/src/config.js`
- Test: `quick-vis-ui/test/config.test.js`

- [ ] **Step 1: Write the failing test**

```javascript
// quick-vis-ui/test/config.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { loadConfig } from '../src/config.js';
import fs from 'fs';
import path from 'path';
import os from 'os';

describe('loadConfig', () => {
  it('throws if file missing', () => {
    assert.throws(() => loadConfig('/nonexistent/quick-vis-ui.config.json'));
  });
  it('parses valid config and resolves relative paths', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qvu-'));
    const cfgPath = path.join(dir, 'quick-vis-ui.config.json');
    const coll = path.join(dir, 'c.json');
    fs.writeFileSync(coll, '{}');
    fs.writeFileSync(
      cfgPath,
      JSON.stringify({
        server: { host: '127.0.0.1', port: 3999, requireToken: false },
        runnerDir: './runner',
        runners: [
          {
            id: 'a',
            label: 'A',
            type: 'quick_vis_newman',
            collection: './c.json',
            envTemplate: './e.json',
            reportDir: './out',
          },
        ],
      })
    );
    fs.mkdirSync(path.join(dir, 'runner'));
    fs.writeFileSync(path.join(dir, 'e.json'), '{"values":[]}');

    const c = loadConfig(cfgPath);
    assert.strictEqual(c.runners[0].collectionResolved, path.join(dir, 'c.json'));
    assert.strictEqual(c.runners[0].envTemplateResolved, path.join(dir, 'e.json'));
    assert.strictEqual(c.runners[0].reportDirResolved, path.join(dir, 'out'));
    assert.strictEqual(c.runnerDirResolved, path.join(dir, 'runner'));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd quick-vis-ui && node --test test/config.test.js`  
Expected: FAIL（`loadConfig` 未定義或路徑解析錯誤）

- [ ] **Step 3a: Add example config（可與實作一併提交）**

```json
// quick-vis-ui/quick-vis-ui.config.example.json
{
  "server": { "host": "127.0.0.1", "port": 3847, "requireToken": false },
  "runnerDir": "/ABS/PATH/TO/quick-vis-runner",
  "runners": [
    {
      "id": "quick_vis",
      "label": "QUICK_VIS V2",
      "type": "quick_vis_newman",
      "collection": "../QUICK_VIS_API_CHECKING(VENDOR)_V2.postman_collection.json",
      "envTemplate": "../config/env-templates/QUICK_VIS.env.json",
      "reportDir": "../reports"
    }
  ]
}
```

（路徑相對於設定檔所在目錄 `quick-vis-ui/`；`runnerDir` 建議先用絕對路徑避免歧義。）

- [ ] **Step 3b: Write minimal implementation**

```javascript
// quick-vis-ui/src/config.js
import fs from 'fs';
import path from 'path';

export function loadConfig(configPath) {
  const abs = path.resolve(configPath);
  const raw = fs.readFileSync(abs, 'utf8');
  const j = JSON.parse(raw);
  const base = path.dirname(abs);
  if (!j.server?.port) throw new Error('config.server.port required');
  const runnerDir = j.runnerDir || './';
  const out = {
    configPath: abs,
    server: {
      host: j.server.host ?? '127.0.0.1',
      port: j.server.port,
      requireToken: Boolean(j.server.requireToken),
      token: process.env.QUICK_VIS_UI_TOKEN || j.server.token || '',
    },
    runnerDirResolved: path.resolve(base, runnerDir),
    runners: (j.runners || []).map((r) => ({
      ...r,
      collectionResolved: r.collection ? path.resolve(base, r.collection) : null,
      envTemplateResolved: r.envTemplate ? path.resolve(base, r.envTemplate) : null,
      reportDirResolved: r.reportDir ? path.resolve(base, r.reportDir) : null,
      cwdResolved: r.cwd ? path.resolve(base, r.cwd) : base,
    })),
  };
  return out;
}
```

```json
{
  "name": "quick-vis-ui",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "start": "node src/server.js",
    "test": "node --test test/"
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd quick-vis-ui && node --test test/config.test.js`  
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add quick-vis-ui/package.json quick-vis-ui/src/config.js quick-vis-ui/test/config.test.js quick-vis-ui/quick-vis-ui.config.example.json
git commit -m "feat(quick-vis-ui): config loader and project scaffold"
```

---

### Task 2: 認證中介層（loopback vs 非 loopback）

**Files:**
- Create: `quick-vis-ui/src/auth.js`
- Test: `quick-vis-ui/test/auth.test.js`

- [ ] **Step 1: Write the failing test**

```javascript
// quick-vis-ui/test/auth.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { assertApiAuthorized } from '../src/auth.js';

describe('assertApiAuthorized', () => {
  it('allows all when bind is loopback and requireToken false', () => {
    assert.doesNotThrow(() =>
      assertApiAuthorized(
        { server: { requireToken: false, token: 'x' } },
        { headers: {} },
        '127.0.0.1'
      )
    );
  });
  it('rejects when bind is 0.0.0.0 and no bearer', () => {
    assert.throws(
      () =>
        assertApiAuthorized(
          { server: { requireToken: false, token: 'secret' } },
          { headers: {} },
          '0.0.0.0'
        ),
      /401/
    );
  });
  it('accepts valid bearer when bind is 0.0.0.0', () => {
    assert.doesNotThrow(() =>
      assertApiAuthorized(
        { server: { requireToken: false, token: 'secret' } },
        { headers: { authorization: 'Bearer secret' } },
        '0.0.0.0'
      )
    );
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

Run: `cd quick-vis-ui && node --test test/auth.test.js`

- [ ] **Step 3: Implementation**

```javascript
// quick-vis-ui/src/auth.js
import crypto from 'crypto';

export function clientAddressIsLoopback(addr) {
  if (!addr) return true;
  const a = addr.replace(/^::ffff:/, '');
  return a === '127.0.0.1' || a === '::1';
}

function timingSafeEqual(a, b) {
  const ba = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function bindIsLocalOnly(bindHost) {
  return bindHost === '127.0.0.1' || bindHost === '::1';
}

/**
 * @param config - loadConfig 結果
 * @param {import('http').IncomingMessage} req
 * @param {string} bindHost - listen() 使用的 host（來自設定檔）
 */
export function assertApiAuthorized(config, req, bindHost) {
  const mustAuth = !bindIsLocalOnly(bindHost) || config.server.requireToken;
  if (!mustAuth) return;

  const expected = config.server.token;
  if (!expected) {
    const e = new Error('server.token or QUICK_VIS_UI_TOKEN required for this bind mode');
    e.statusCode = 500;
    throw e;
  }
  const h = req.headers?.authorization || '';
  const m = /^Bearer\s+(.+)$/i.exec(h);
  const got = m ? m[1].trim() : '';
  if (!timingSafeEqual(got, expected)) {
    const e = new Error('Unauthorized');
    e.statusCode = 401;
    throw e;
  }
}
```

規格對照：**僅當綁定 `127.0.0.1` 或 `::1` 且 `requireToken: false`** 可略過 Bearer；**`0.0.0.0` 或具體區網 IP 綁定**一律 `mustAuth`。**啟動時**若非 local-only 綁定且無 token → `process.exit(1)`（Task 5）。

- [ ] **Step 4: Run test — PASS**

- [ ] **Step 5: Commit** — `test(quick-vis-ui): auth middleware`

---

### Task 3: Postman env 合併、遮罩、暫存檔

**Files:**
- Create: `quick-vis-ui/src/env-merge.js`
- Test: `quick-vis-ui/test/env-merge.test.js`

- [ ] **Step 1: Write the failing test**

```javascript
// quick-vis-ui/test/env-merge.test.js
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { mergeEnvValues, maskSummary, writeTempEnvFile } from '../src/env-merge.js';
import fs from 'fs';

describe('env-merge', () => {
  it('mergeEnvValues applies overrides by key', () => {
    const base = { values: [{ key: 'vendor', value: 'a', enabled: true }] };
    const out = mergeEnvValues(base, { vendor: 'b' });
    assert.strictEqual(out.values.find((v) => v.key === 'vendor').value, 'b');
  });
  it('maskSummary masks sensitive keys', () => {
    const s = maskSummary({ password: 'x', vendor: 'v' });
    assert.strictEqual(s.password, '***');
    assert.strictEqual(s.vendor, 'v');
  });
  it('writeTempEnvFile writes valid JSON', () => {
    const p = writeTempEnvFile(
      { values: [{ key: 'k', value: 'v', enabled: true }] },
      'run-1'
    );
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    assert.ok(j.values);
    fs.unlinkSync(p);
  });
});
```

- [ ] **Step 2: Run — FAIL**

- [ ] **Step 3: Implementation**

```javascript
// quick-vis-ui/src/env-merge.js
import fs from 'fs';
import os from 'os';
import path from 'path';

export function mergeEnvValues(postmanEnv, overrides) {
  const values = Array.isArray(postmanEnv.values) ? [...postmanEnv.values] : [];
  const map = new Map(values.map((v) => [v.key, { ...v }]));
  for (const [k, val] of Object.entries(overrides || {})) {
    if (map.has(k)) map.get(k).value = String(val);
    else map.set(k, { key: k, value: String(val), enabled: true, type: 'default' });
  }
  return { id: postmanEnv.id, name: postmanEnv.name, values: [...map.values()] };
}

function sensitiveKey(k) {
  return /password|token|secret/i.test(k);
}

export function maskSummary(flat) {
  const o = {};
  for (const [k, v] of Object.entries(flat)) {
    o[k] = sensitiveKey(k) ? '***' : v;
  }
  return o;
}

export function writeTempEnvFile(postmanEnv, runId) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `qvu-env-${runId}-`));
  const p = path.join(dir, 'env.json');
  fs.writeFileSync(p, JSON.stringify(postmanEnv, null, 2), 'utf8');
  return p;
}
```

表單送來的 `overrides` 為 `{ key: value }` 平面物件；載入範本時先 `JSON.parse` 整份 Postman environment。

- [ ] **Step 4: Run — PASS**

- [ ] **Step 5: Commit** — `feat(quick-vis-ui): env merge and temp file`

---

### Task 4: 執行器 — `quick_vis_newman` 與 stub `command`

**Files:**
- Create: `quick-vis-ui/src/run-state.js`
- Create: `quick-vis-ui/src/runners/quick-vis-newman.js`
- Create: `quick-vis-ui/src/runners/command-runner.js`
- Create: `quick-vis-ui/src/runners/index.js`

- [ ] **Step 1: run-state 單元測試**

```javascript
// quick-vis-ui/test/run-state.test.js
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { tryAcquireRun, releaseRun } from '../src/run-state.js';

beforeEach(() => releaseRun());

describe('run-state', () => {
  it('second acquire fails', () => {
    assert.strictEqual(tryAcquireRun(), true);
    assert.strictEqual(tryAcquireRun(), false);
    releaseRun();
    assert.strictEqual(tryAcquireRun(), true);
  });
});
```

```javascript
// quick-vis-ui/src/run-state.js
let busy = false;
export function tryAcquireRun() {
  if (busy) return false;
  busy = true;
  return true;
}
export function releaseRun() {
  busy = false;
}
```

- [ ] **Step 2: quick-vis-newman — spawn 實作要點**

- `spawn('node', [path.join(runnerDir, 'run-with-screenshot.js'), collection, envFile, reportDir], { shell: false, cwd: runnerDir })`
- 將 `stdout`/`stderr` 收集成字串陣列或單一 buffer，供 API 輪詢（執行結束後整段回傳即可滿足 spec「最後 N 行」之 MVP）
- `close` 時 `releaseRun()`；exit code !== 0 仍回傳日誌

- [ ] **Step 3: command-runner 白名單**

- 設定僅允許 `command` 為字串陣列，**禁止** `shell: true`
- `stub`：`["node", "-e", "console.log('stub ok'); process.exit(0);"]`

- [ ] **Step 4: `runners/index.js`**

```javascript
import { spawnQuickVisNewman } from './quick-vis-newman.js';
import { spawnCommand } from './command-runner.js';

export function startRunner(config, runner, paths) {
  if (runner.type === 'quick_vis_newman') {
    return spawnQuickVisNewman(config.runnerDirResolved, paths.collection, paths.envFile, paths.reportDir);
  }
  if (runner.type === 'command') {
    return spawnCommand(runner.command, runner.cwdResolved || process.cwd());
  }
  throw new Error(`Unknown runner type: ${runner.type}`);
}
```

- [ ] **Step 5: Commit** — `feat(quick-vis-ui): runner spawn and global lock`

---

### Task 5: HTTP `server.js` 與 API

**Files:**
- Create: `quick-vis-ui/src/server.js`
- Modify: `quick-vis-ui/package.json`（若加入 `express` 則 `npm install express`；**YAGNI** 可用原生 `http`）

**API（全部 JSON）：**

| 方法 | 路徑 | 說明 |
|------|------|------|
| GET | `/api/health` | 不需 auth；`{ ok: true }` |
| GET | `/api/config` | auth 後回傳 runners 的 `id`,`label` 與各 `envTemplate` 解析後的 **keys 列表**（不帶值） |
| GET | `/api/runners/:id/template` | auth；回傳目前範本 JSON（供表單填預設） |
| PUT | `/api/runners/:id/template` | auth；body 為完整 Postman env JSON，寫回 `envTemplateResolved` 檔案 |
| POST | `/api/runners/:id/run` | auth；body `{ values: { key: value } }`；若 `!tryAcquireRun()` 回 **409**；合併 env → 暫存檔 → `startRunner`；回 `{ runId }` |
| GET | `/api/runs/:runId` | auth；`{ status: running|done|error, exitCode, log }` |

**啟動檢查：** 若 `server.host === '0.0.0.0'`（或非 loopback）且 `!config.server.token && !process.env.QUICK_VIS_UI_TOKEN`，`console.error` 後 `process.exit(1)`。

**靜態檔：** `public/` 對應 `/`，`index.html` 對於非 API 路徑。

- [ ] **Step 1:** 實作 `server.js`（原生 `http` 範式：parse URL、method、`JSON` body 讀取）
- [ ] **Step 2:** 以手動 `curl` 驗證 health、401、409、run stub（見 Step 3）
- [ ] **Step 3: 手動驗證指令**

```bash
export QUICK_VIS_UI_TOKEN=devtoken
# 先複製 example 為 quick-vis-ui.config.json 並填 runnerDir 指向本機 ~/quick-vis-runner
cd quick-vis-ui && node src/server.js
# 另一終端
curl -s http://127.0.0.1:<設定檔中的_port>/api/health
curl -s -H "Authorization: Bearer devtoken" http://127.0.0.1:<設定檔中的_port>/api/config
```

- [ ] **Step 4: Commit** — `feat(quick-vis-ui): http server and APIs`

---

### Task 6: 前端 SPA（`public/`）

**Files:**
- Create: `quick-vis-ui/public/index.html`
- Create: `quick-vis-ui/public/app.js`
- Create: `quick-vis-ui/public/styles.css`（可選，極簡）

- [ ] **Step 1:** `index.html` 載入 `app.js`；一個 `<select id="runner">`、動態表單容器、token 輸入（存 `localStorage`）、Execute 按鈕、log `<pre>`、iframe 或 link 開 `newman-report.html`、三張 `<img>` 指向 `/api/reports/...` 或由後端代理靜態報告目錄

**報告與快照讀取：** 新增 `GET /api/runners/:id/artifacts/*` 或 `GET /api/artifacts/report` 與 `GET /api/artifacts/snapshot/:n` **需 auth**，以 `fs.createReadStream` 送出 `newman-report.html` 與 `game-launch-*-snapshot.png`（避免開第二個無驗證的靜態埠）。規格要求非 loopback 時讀取報告亦需驗證。

- [ ] **Step 2:** `app.js`：fetch 帶 `Authorization: Bearer`；轮詢 `GET /api/runs/:id` 至 `done`
- [ ] **Step 3:** 動態表單：key 名稱若符合敏感規則（`password` / `token` / `secret`，不分大小寫）使用 `<input type="password">`
- [ ] **Step 4:** 參數摘要區：顯示 `maskSummary` 結果（後端可在 run 回應附帶，或前端本地遮罩）

- [ ] **Step 5: Commit** — `feat(quick-vis-ui): browser UI and artifact routes`

---

### Task 7: 範例設定、目錄、README

**Files:**
- Create: `config/env-templates/QUICK_VIS.env.json.example`
- Create: `reports/.gitkeep`
- Modify: `quick-vis-ui/quick-vis-ui.config.example.json`（補齊 stub runner、與 Task 1 範例合併為一份完整範例）
- Create: `quick-vis-ui/README.md`

**`quick-vis-ui.config.example.json` 要点：**

```json
{
  "server": { "host": "127.0.0.1", "port": 3847, "requireToken": false },
  "runnerDir": "../../quick-vis-runner",
  "runners": [
    {
      "id": "quick_vis",
      "label": "QUICK_VIS V2 (Newman + snapshots)",
      "type": "quick_vis_newman",
      "collection": "../QUICK_VIS_API_CHECKING(VENDOR)_V2.postman_collection.json",
      "envTemplate": "../config/env-templates/QUICK_VIS.env.json",
      "reportDir": "../reports"
    },
    {
      "id": "stub",
      "label": "Stub runner",
      "type": "command",
      "command": ["node", "-e", "console.log('stub'); process.exit(0);"],
      "envTemplate": "../config/env-templates/QUICK_VIS.env.json",
      "reportDir": "../reports"
    }
  ]
}
```

路徑相對於 **設定檔所在目錄**（`quick-vis-ui/`）。

README 需說明：模式 A、模式 B（`host`、`QUICK_VIS_UI_TOKEN`）、防火牆、與既有 `run-with-screenshot` 對齊之產檔名（`newman-report.html`、`game-launch-{1,15,16}-snapshot.png`）。

- [ ] **Step 1:** 撰寫 README
- [ ] **Step 2:** Commit — `docs(quick-vis-ui): README and examples`

---

### Task 8: 驗收對照 spec §9

- [ ] **(1)** 本機瀏覽器跑 `quick_vis`，確認 `reports/newman-report.html` 與三 PNG 與直接跑 `run-with-screenshot` 一致。
- [ ] **(2)** 範本新增 key → UI 出現欄位 → run 後暫存 env 含該 key。
- [ ] **(3)** 選 `stub` 執行成功且 log 可見。
- [ ] **(4)** `host` 改 `0.0.0.0`、設 token：無 Bearer 的 **`POST /api/runners/:id/run`** 與 **`GET /api/config`**（及其他 `/api/*` 除 health）皆須 **401**（符合規格 §9：執行請求不得匿名）。

---

## 依賴既有 runner 的約定

- `runnerDir` 必須含已 `npm install` 的 `newman`、`puppeteer` 與 `run-with-screenshot.js`（與現有 `~/quick-vis-runner` 一致）。
- 若同事僅 clone AUTOTEST，需在 README 註明：複製 `quick-vis-runner` 或將 `runnerDir` 指向共用路徑。

---

## Plan review

已執行 plan-document-reviewer：補強 Task 8 驗收（含匿名 `POST .../run`）、檔案表與 `auth.js` 匯出名一致、Task 6 敏感欄位 `type=password`、Task 7 範例檔改為「Modify」、curl 占位符說明。
