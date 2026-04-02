# QUICK_VIS 自動化測試 — 瀏覽器 UI 與多人使用 — 設計規格

**日期：** 2026-03-25  
**狀態：** 待實作計畫（`writing-plans`）  
**相關資產：** `QUICK_VIS_API_CHECKING(VENDOR)_V2.postman_collection.json`（`Test_B2C` 內 `1.Game_Launch`、`15.Game_Launch string`、`16.Game_Launch XX`）

## 1. 目標

1. 以**瀏覽器 UI** 取代終端機互動，完成：載入／編輯環境參數 → 確認 → 執行 QUICK_VIS（Newman HTML 報告 + 上述三請求對應之頁面快照）。
2. **參數可擴充**：新增 key 時以 JSON 範本為準，UI 動態產生欄位；未來新增其他驗證腳本時以「執行器註冊」擴充，不重寫核心 UI。
3. **可分享給他人使用**：支援兩種互補模式（見 §5），在分享場景下**必須**滿足安全預設（見 §6）。

## 2. 非目標（本版不做）

- 對外公開網際網路部署且無驗證的執行端點。
- 多租戶帳號系統、RBAC、審計日誌（若未來需要另開規格）。
- 取代 Postman Collection 內測試邏輯本身（仍由 Newman 執行 collection）。

## 3. 架構概要

| 層級 | 職責 |
|------|------|
| 前端（單頁） | 依執行器與參數範本渲染表單；觸發執行；顯示狀態、日誌摘要、報告連結與快照預覽。 |
| 後端（Node HTTP） | 讀寫設定與暫存 env；驗證請求；啟動子程序／呼叫既有 runner（與現有 `quick-vis-runner` 行為對齊：Newman + Puppeteer 三快照）。 |
| 設定 | 執行器註冊表 + 各執行器之 `envTemplate` 路徑 + collection／report 路徑。**決策：** 採 **單一 UI 設定檔**（例如 `quick-vis-ui.config.json`）為準，內含 `runners`、`server`（host／port／token）、路徑欄位；可選 `extends` 或複製既有 `quick-vis-config.json` 欄位以避免雙處維護（實作計畫擇一具體格式）。 |

## 4. 參數與執行器擴充模型

### 4.1 環境參數範本（JSON）

- 沿用既有 key 集合（如 `vendor`、`game_code`、`merchant`、`tcg-vis`、`username`、`password` 等）。
- UI 依範本 **動態產生欄位**；範本新增 key → 無需改前端程式即可出現新欄位。
- 支援「另存為範本」或「從範本載入」以取代終端 `prompt-params` 互動。
- **儲存位置（預設）：** 範本為專案內或設定檔指定之路徑下的 **一般檔案**（例如 `config/env-templates/QUICK_VIS.env.json`）；**不**自動提交版控，由團隊約定是否 `.gitignore` 私密範本。執行時使用的暫存 env 檔寫入 **本機暫存目錄**（如 OS temp），避免多人同機時互相覆寫時可加執行 ID 後綴（實作計畫細化）。
- **敏感欄位：** 名稱含 `password`、`token`、`secret`（不分大小寫）之 key 於表單使用 **password 型輸入**；參數摘要預設 **遮罩** 這些值。

### 4.2 執行器註冊表

每筆至少包含：

- `id`（程式用）、`label`（UI 顯示）
- `envTemplate` 路徑
- 執行方式：`command` 或內建 `type`（例如 `quick_vis_newman` 對應現有 collection + `run-with-screenshot` 流程）
- `outputs`：報告目錄、`newman-report.html`、三張 snapshot 檔名規則（供 UI 顯示／輪詢）

新增「其他驗證腳本」時：**新增註冊項目** +（可選）新 env 範本；核心 UI 只負責通用表單與「執行／顯示產出」。

## 5. 多人／分享使用模式

### 模式 A — 發佈專案，各人本機執行（主要、預設）

- 將 AUTOTEST（或獨立 `quick-vis-ui` 套件）以 repo／zip 分享；他人 `git clone`、設定 `env` 範本與路徑後執行 `npm start`（或文件化之一鍵指令）。
- 伺服器預設僅綁定 **`127.0.0.1`**，等同僅本機瀏覽器可開。
- **優點**：無需對外開埠、權責清楚（各人用自己的參數與網路環境）。

### 模式 B — 同一區網／VPN 內「共用一台機器上的 UI」（可選）

- 設定檔允許 `host: "0.0.0.0"` 與 `port`，使同事以 `http://<主機區網IP>:port` 存取。
- **必須**啟用 **共享密鑰驗證**（例如環境變數 `QUICK_VIS_UI_TOKEN`，請求標頭 `Authorization: Bearer <token>` 或登入頁取得 session；具體實作由實作計畫定案，但規格要求：**非 loopback 綁定時不得無驗證執行**）。
- **並行執行（模式 B 必須定案）：** 預設 **同一時間僅允許一筆** runner 執行中；若收到第二筆「執行」請求則回傳 **409**（或同等明確錯誤）並提示等待。實作可選未來擴充為佇列，本版不強制。
- 文件需註明：防火牆最小權限、僅信任網路、建議 HTTPS（反向代理）若跨不安全網路。

兩種模式皆符合「分享給其他人使用」：A 為散佈軟體；B 為共用服務。產品預設啟用 A；B 為顯式 opt-in。

## 6. 安全需求

| 情境 | 需求 |
|------|------|
| 僅 `127.0.0.1` | 可選是否仍要求 token（預設可不強制，以降低本機摩擦）。 |
| 綁定非 loopback（`0.0.0.0` 或具體區網 IP） | **強制**驗證；**所有**會暴露敏感資料或可控動作之 HTTP API 皆需相同憑證（含：觸發執行、讀取／串流日誌、讀取 env 與設定、讀取報告與快照之 API；**靜態資產**若會帶出 token 或內嵌敏感狀態亦同）。匿名僅允許公開之登入頁或 health check（若有），且不得洩漏參數。 |
| 子程序 | 後端只允許執行註冊表內白名單指令／內建類型，不得將任意使用者字串當 shell 拼接執行。 |

## 7. 與現有 runner 的銜接

- Collection：`QUICK_VIS_API_CHECKING(VENDOR)_V2.postman_collection.json`（路徑可設定）。
- 快照標的：與現有邏輯一致之 **1／15／16** Game Launch 流程與輸出檔名（與 `run-quick-vis` 技能描述對齊）。
- 根層級 Collection `prerequest` 不得覆寫由 UI／env 注入之變數（維持現有文件原則）。

## 8. UX 要點

- 執行前顯示「將使用的參數摘要」（可摺疊全文 JSON）。
- 執行中：進度狀態 + 可捲動日誌（最後 N 行或 SSE／輪詢，由實作計畫選定）。
- 完成：開啟／內嵌 `newman-report.html`；顯示三張 PNG 預覽與下載連結。

## 9. 驗收標準

1. 在本機瀏覽器完成一次完整執行，產出與既有終端流程**同等**之 `newman-report.html` 與三快照（內容因環境而異，但檔案存在且對應正確請求）。
2. 於 env 範本新增一測試用 key 後，UI 出現對應欄位且值會寫入執行用 env。
3. 註冊表新增第二個 stub 執行器（可為 no-op 或 echo）後，UI 可選擇並觸發，證明擴充路徑可行。
4. 當 `host` 設為對外介面時，無 token 的執行請求被拒絕（401/403）。

## 10. 後續流程

- 本規格通過審查與使用者確認後，由 **`writing-plans`** 產出實作計畫（目錄結構、依賴、API 列表、檔案路徑）。
