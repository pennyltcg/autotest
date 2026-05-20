#!/usr/bin/env node
/**
 * 執行 Newman collection，產出 Newman HTML 報告，
 * 並從 1 / 15 / 16 Game_Launch 的 response 取得 game_url，
 * 開啟網頁、確認載入完畢後截圖存至 report 目錄。
 */

const newman = require('newman');
const path = require('path');
const fs = require('fs');
const { VariableScope } = require('postman-collection');

const COLLECTION = process.argv[2];
const ENV_FILE = process.argv[3];
const REPORT_DIR = process.argv[4];

if (!COLLECTION || !ENV_FILE || !REPORT_DIR) {
  console.error('請經由設定檔執行（run-quick-vis.js），勿直接呼叫本腳本。需傳入: collection, envFile, reportDir');
  process.exit(1);
}

console.log('run-with-screenshot 收到的參數:');
console.log('  collection:', COLLECTION);
console.log('  envFile:', ENV_FILE);
console.log('  reportDir:', REPORT_DIR);

// 直接讀取 env 檔並以 VariableScope 實例傳給 Newman，確保變數被正確套用
let environmentInput;
try {
  const envRaw = fs.readFileSync(ENV_FILE, 'utf8');
  const envObj = JSON.parse(envRaw);
  const vendorObj = envObj.values && envObj.values.find((v) => v.key === 'vendor');
  const gameCodeObj = envObj.values && envObj.values.find((v) => v.key === 'game_code');
  console.log('  本次 env: vendor =', vendorObj ? vendorObj.value : '(無)', ', game_code =', gameCodeObj ? gameCodeObj.value : '(無)');
  environmentInput = new VariableScope(envObj);
} catch (e) {
  console.error('無法讀取 env 檔，將以路徑傳入:', e.message);
  environmentInput = ENV_FILE;
}

// 載入 collection 並確保有 root-level name，避免 htmlextra 讀取 summary.collection.name 時報錯
let collectionInput = COLLECTION;
if (typeof COLLECTION === 'string' && COLLECTION.length > 0) {
  try {
    const raw = JSON.parse(fs.readFileSync(COLLECTION, 'utf8'));
    if (raw && typeof raw === 'object') {
      if (!raw.name && raw.info && typeof raw.info.name === 'string') {
        raw.name = raw.info.name;
      }
      if (!raw.name) {
        raw.name = path.basename(COLLECTION, '.json') || 'Newman Collection';
      }
      collectionInput = raw;
    }
  } catch (e) {
    console.warn('無法預先載入 collection JSON，將以路徑傳入 Newman:', e.message);
  }
}

const TIMESTAMP = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const REPORT_HTML = path.join(REPORT_DIR, `newman-report-${TIMESTAMP}.html`);

// 要擷取 game_url 並快照的三個 request 名稱（V2 collection）
const GAME_LAUNCH_NAMES = ['1.Game_Launch', '15.Game_Launch string', '16.Game_Launch XX'];

/** 從 request 名稱取得檔名代號（用於存檔） */
function slugForName(name) {
  if (name === '1.Game_Launch') return '1';
  if (name === '15.Game_Launch string') return '15';
  if (name === '16.Game_Launch XX') return '16';
  return name.replace(/\s+/g, '-').replace(/[^a-zA-Z0-9-]/g, '');
}

/**
 * 從 Newman executions 收集多筆 game_url，回傳 Map<requestName, url>。
 */
function getGameUrlsFromExecutions(executions) {
  const map = new Map();
  if (!executions || !Array.isArray(executions)) return map;
  for (const exec of executions) {
    const name = exec.item?.name || exec.item?.request?.name || '';
    if (!GAME_LAUNCH_NAMES.includes(name)) continue;
    if (map.has(name)) continue;
    try {
      const response = exec.response;
      if (!response) continue;
      let body = response.stream || response.body;
      if (Buffer.isBuffer(body)) body = body.toString('utf8');
      if (body && typeof body.toString === 'function' && !Buffer.isBuffer(body)) body = body.toString();
      if (typeof body !== 'string') continue;
      const data = JSON.parse(body);
      const url = data && (data.game_url || data.gameUrl);
      if (url && typeof url === 'string') map.set(name, url);
    } catch (e) {
      // skip parse error
    }
  }
  return map;
}

// 確認頁面載入完成後再等待的額外時間（毫秒），確保遊戲/內容已渲染
const SNAPSHOT_WAIT_AFTER_LOAD_MS = 20000;

/**
 * 開啟 gameUrl，等待頁面載入完成後截圖存至 outputPath。
 */
async function takeSnapshot(gameUrl, outputPath) {
  const puppeteer = require('puppeteer');
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(gameUrl, { waitUntil: 'networkidle2', timeout: 45000 });
    await page.waitForFunction(
      () => document.readyState === 'complete',
      { timeout: 10000 }
    );
    await new Promise((r) => setTimeout(r, SNAPSHOT_WAIT_AFTER_LOAD_MS));
    await page.screenshot({ path: outputPath, fullPage: false });
    return outputPath;
  } finally {
    await browser.close();
  }
}

fs.mkdirSync(REPORT_DIR, { recursive: true });

newman.run(
  {
    collection: collectionInput,
    environment: environmentInput,
    globals: new VariableScope({ id: 'quick-vis-globals', name: 'globals', values: [] }),
    reporters: ['htmlextra'],
    reporter: {
      htmlextra: {
        export: REPORT_HTML,
        title: 'QUICK_VIS API Checking (VENDOR)',
      },
    },
  },
  async (err, summary) => {
    if (err) {
      console.error(err);
      process.exit(1);
    }

    const reportLatest = path.join(REPORT_DIR, 'newman-report.html');
    if (fs.existsSync(REPORT_HTML)) {
      fs.copyFileSync(REPORT_HTML, reportLatest);
      console.log('報告已產出:', REPORT_HTML);
      console.log('最新:', reportLatest);
    }

    const executions = summary?.run?.executions;
    const gameUrls = getGameUrlsFromExecutions(executions);

    for (const name of GAME_LAUNCH_NAMES) {
      const url = gameUrls.get(name);
      const slug = slugForName(name);
      const snapshotTimestamp = path.join(REPORT_DIR, `game-launch-${slug}-snapshot-${TIMESTAMP}.png`);
      const snapshotLatest = path.join(REPORT_DIR, `game-launch-${slug}-snapshot.png`);
      if (url) {
        console.log(`${name} game_url:`, url);
        try {
          await takeSnapshot(url, snapshotTimestamp);
          fs.copyFileSync(snapshotTimestamp, snapshotLatest);
          console.log('快照已儲存:', snapshotTimestamp);
          console.log('最新快照:', snapshotLatest);
        } catch (e) {
          console.error(`${name} 截圖失敗:`, e.message);
        }
      } else {
        console.log(`未取得 ${name} 的 game_url，略過截圖。`);
      }
    }

    process.exit(summary.run.failures.length > 0 ? 1 : 0);
  }
);
