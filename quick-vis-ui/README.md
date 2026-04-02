# quick-vis-ui

瀏覽器操作 QUICK_VIS Postman collection：編輯環境參數、執行 Newman + 1/15/16 Game Launch 快照（透過既有 `run-with-screenshot.js`），並在頁面上檢視報告與截圖。

## 需求

- Node.js 18+
- **quick-vis-runner** 目錄內須有 `run-with-screenshot.js`，且已執行過 **`npm install`**（安裝 `newman`、`newman-reporter-htmlextra`、`postman-collection`、`puppeteer`）。若出現 `Cannot find module 'newman'`，請在該目錄執行：`npm install`

## 安裝

```bash
cd quick-vis-ui
# 無額外 npm 依賴；若日後加入再 npm install
```

## 設定

1. 複製範例設定並編輯 **`runnerDir`** 為本機 `quick-vis-runner` 的**絕對路徑**：

   ```bash
   cp quick-vis-ui.config.example.json quick-vis-ui.config.json
   ```

2. 複製環境範本（與設定檔內 `envTemplate` 路徑一致）：

   ```bash
   cp ../config/env-templates/QUICK_VIS.env.json.example ../config/env-templates/QUICK_VIS.env.json
   ```

   依實際 vendor／API 填入數值。敏感檔可加入 `.gitignore`。

3. 可選：透過環境變數指定設定檔路徑：

   ```bash
   export QUICK_VIS_UI_CONFIG=/absolute/path/to/quick-vis-ui.config.json
   ```

## 啟動

在 **`quick-vis-ui` 目錄**下（使預設 `quick-vis-ui.config.json` 生效）：

```bash
npm start
```

瀏覽器開啟顯示的 URL（預設 `http://127.0.0.1:3847`）。

### 模式 A — 僅本機（預設）

- `server.host` 設為 `127.0.0.1`，`requireToken: false` 時可不填 Bearer。
- 適合每人自己 clone 專案在本機跑。

### 模式 B — 區網／VPN 共用一台機器

1. `server.host` 設為 `0.0.0.0`，`server.port` 自訂。
2. **必須**設定 **`QUICK_VIS_UI_TOKEN`** 環境變數或設定檔內 `server.token`。
3. 啟動後其他人在瀏覽器輸入欄填入相同 token（存於 localStorage）。
4. 同一時間僅允許一筆執行；重複執行會得到 **409**。
5. 僅在信任網路使用；跨不安全網路請加反向代理與 HTTPS。

若綁定 `0.0.0.0` 卻未設定 token，程序會拒絕啟動。

## API 摘要

| 方法 | 路徑 | 說明 |
|------|------|------|
| GET | `/api/health` | 不需驗證 |
| GET | `/api/config` | 執行器列表與 env keys |
| GET/PUT | `/api/runners/:id/template` | 讀寫 Postman environment JSON |
| POST | `/api/runners/:id/run` | 執行（body: `{ "values": { "key": "..." } }`） |
| GET | `/api/runs/:runId` | 狀態與日誌 |
| GET | `/api/runners/:id/artifacts/<filename>` | 報告／快照（檔名白名單） |

非本機綁定時，上表除 `health` 外皆需標頭：`Authorization: Bearer <token>`。

## 產出檔案

與 `run-with-screenshot.js` 一致，寫入各 runner 的 `reportDir`：

- `newman-report.html`
- `game-launch-1-snapshot.png`、`game-launch-15-snapshot.png`、`game-launch-16-snapshot.png`

## 測試

```bash
npm test
```

## 擴充執行器

在 `quick-vis-ui.config.json` 的 `runners` 陣列新增一筆：

- `type: "quick_vis_newman"`：`collection`、`envTemplate`、`reportDir` 必填。
- `type: "command"`：`command` 為 argv 陣列（**禁止** shell），可選 `cwd`、`envTemplate`（供表單用）。
