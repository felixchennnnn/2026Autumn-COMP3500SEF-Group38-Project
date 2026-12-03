# 06 — G 的 Firebase／GitHub 設定 Checklist

> **2026-12-03 分工對照（9 人）**：A = Liu Ya Tao（Team Leader + F.2）、B = Yim Pak Him（需求）、C = Liu Yizhen（架構）、D = LO Hong Chun（資料）、E = Chang Ruining（登入／庫存）、F = Chen Heung Keun（F.1 後端／訂單／追蹤）、G = Lai Ching Lam（GitHub／CI／部署）、H = Liu Yueyuan（測試用例）、I = Chan Yat Fung（Bug／回歸）。本文件原有的 E／F／G 是舊模組標籤；完整分配與邊界見 [`14-contribution-plan.md`](./14-contribution-plan.md)。

> 對象：G（整合、CI、部署）。  
> 目標：把本機 scaffold 變成可協作、可 CI、可部署的 Firebase 專案。  
> 這份文件只列**需要人工在 GitHub／Firebase Console 完成**的步驟；repo 內已建立的檔案見文末。  
> **2026-11-11 狀態**：repo 內的 CI、deploy workflow、rules、indexes、E2E 與本機驗證均已完成；下列打勾項目仍需要 G 以真實 Firebase／GitHub 帳號操作。

## 0. 本機需求

- Node.js 22 LTS（`.nvmrc` 已設 22；Node 24 可開發，但 Functions runtime 用 22）
- npm 10+
- **Java 21**（Firestore emulator 需要；Windows 可用 `winget install Microsoft.OpenJDK.21`。JDK 17 已不夠，firebase-tools 15 會拒絕）
- Firebase CLI（`npm i -g firebase-tools` 或直接用 repo 的 `npx firebase`）
- Git

---

## 1. GitHub repo 與協作

### 1.1 建立 repo

repo 已經存在（`https://github.com/chenheungkuen-beep/wms-phase1.git`），以下步驟僅供重建或換 remote 時參考：

```bash
git init
git add .
git commit -m "chore: scaffold React + Firebase WMS"
git remote add origin git@github.com:<ORG>/<REPO>.git
git branch -M main
git push -u origin main
```

- 把 E、F 加為 collaborator（Settings → Collaborators）。
- 建議把 `CODEOWNERS` 的 `@your-github-handle` 換成真實帳號。

### 1.2 保護 `main`

Settings → Branches → Add branch protection rule：

- [ ] Require a pull request before merging
- [ ] Require approvals：1
- [ ] Dismiss stale pull request approvals when new commits are pushed
- [ ] Require status checks to pass：選 `ci / test`
- [ ] Require branches to be up to date before merging
- [ ] Do not allow bypassing the above settings
- [ ] Allow squash merging only（Settings → General → Pull Requests）
- [ ] Automatically delete head branches

### 1.3 Labels／Milestones（建議）

Labels：`feature`、`bug`、`docs`、`ci`、`firestore`、`functions`、`web`、`blocked`。  
Milestones：`M0 基礎`、`M1 讀取`、`M2 揀貨`、`M3 打包標籤`、`M4 派送`、`M5 交接`、`M6 追蹤`、`M7 整合`。

### 1.4 Repo secrets

- [ ] `FIREBASE_SERVICE_ACCOUNT`：service account JSON（見 §3.4）。
- [ ] 若 deploy workflow 用 environment（dev／prod），在 GitHub Environments 各自設定同名 secret。

---

## 2. Firebase 專案

### 2.1 建立專案

- [x] 已建立 `wms-phase1-prod`（顯示名稱 WMS Prod，Web App `WMS Web`）
- [x] 已升級 **Blaze**（Functions／Storage 已成功部署）
- [ ] Billing → Budgets & alerts：設每月 US$10（或課程可接受金額）通知

### 2.2 Firestore

- [x] 已建立 **Native mode** database，region `asia-east1`
- [x] `database/firestore.rules` 與 `database/firestore.indexes.json` 已部署
- [ ] 建好後先不要手動改資料；用 `npm run seed:real`

### 2.3 Authentication

- [ ] Sign-in method → **Google** → Enable（**2026-11-20 實測尚未啟用**：`createAuthUri` 回 `OPERATION_NOT_ALLOWED`；請到 Console 啟用，步驟見 [`docs/12`](./12-google-login.md)）
- [x] Sign-in method → **Email/Password** → Enable（已可用 `@wms.local` demo 帳號登入）
- [ ] 設 project support email
- [ ] OAuth consent screen：External／Testing；加入測試 Google 帳號為 test users
- [ ] Authorized domains：`localhost`、`wms-phase1-prod.web.app`、`wms-phase1-prod.firebaseapp.com`
- [ ] 公司／員工測試 Google Email 寫入 `allowedUsers`：用 Manager 登入 → **使用者開通**（`/manager/allowed-users`）新增（seed 的 `@wms.local` 已存在）；客戶可直接用已驗證 Google 帳號登入自助開通
- [ ] 在 `frontend/.env` 設 `VITE_ENABLE_EMAIL_LOGIN=true`（Hosting build 時才會顯示 Email 表單）

> **Emulator 支援模擬 Google 登入**：按「使用 Google 登入」→ Add new account → 輸入 seed Email（如 `manager@wms.local`）。Packer 的舊揀貨單綁 seed UID，示範 Packer 請用 email／password。詳見 [`docs/12`](./12-google-login.md)。

### 2.4 Storage

- [x] Console → Storage → **Get Started** 建立 bucket
- [x] `database/storage.rules` 已部署
- [ ] 標籤 PDF 路徑：`labels/{packageNo}.pdf`（部署後由函式自動建立）
- [ ] 部署後在 Functions 設定 `LABEL_FONT_PATH`（選填，CJK 字型）

### 2.5 Cloud Functions

- [x] 確認 Blaze
- [x] Runtime：Node.js 22（`backend/package.json`／`firebase.json` 已設；Node 20 已於 2026-10-30 退役）
- [x] Region：`asia-east1`（27 支 function 已部署）
- [x] Artifact Registry cleanup policy：保留 7 天（避免容器映像累積費用）
- [ ] 不要在 Console 手動改 function 設定；用 `firebase deploy`

### 2.6 Hosting

- [x] Hosting site 已建立並部署：<https://wms-phase1-prod.web.app>
- [x] `firebase.json` 的 `hosting.public` 是 `frontend/dist`
- [x] SPA rewrite 已設定

### 2.7 Google Maps（P1）

- [ ] 啟用 Maps JavaScript API
- [ ] 建 API key，限制 HTTP referrer（localhost + Hosting domain）
- [ ] 只放在前端 `VITE_GOOGLE_MAPS_API_KEY`；**不要**放 service account
- [ ] 設 billing budget alert

---

## 3. 本機 CLI 與部署

### 3.1 登入與專案 alias

```bash
npm i -g firebase-tools
firebase login
firebase use --add
```

- `.firebaserc` 已設定 `default`／`dev`／`prod` → `wms-phase1-prod`，`emulator` → `demo-wms`。
- Emulator 指令本來就明確帶 `--project demo-wms`，不受影響。

### 3.2 本機驗證

```bash
npm ci
npm run typecheck
npm test
npm run build

# 第一次：建立前端 env
copy web\.env.example web\.env   # Windows
# cp frontend/.env.example frontend/.env   # macOS/Linux

npm run emulators
# 另一個 terminal
npm run seed
```

- `frontend/.env` 的 `VITE_FIREBASE_*` 填真實 project 的 Web app config；`VITE_USE_EMULATOR=true` 則連 emulator，`false` 連真實 Firebase。
- 目前 `frontend/.env` 已填 `wms-phase1-prod`（`VITE_USE_EMULATOR=false`、`VITE_ENABLE_EMAIL_LOGIN=true`）。
- 開 <http://localhost:5000>（Hosting emulator）或 `npm run dev:web:emulator`（<http://localhost:5173>，讀 `frontend/.env.emulator`）。
- 用 `packer@wms.local` / `Dev@12345` 登入；確認 `syncMyRole` 成功。
- 執行 rules tests：

```bash
# 規則測試（只開 Firestore）
npx firebase emulators:exec --project demo-wms --only firestore "npm run test:rules"

# API-level smoke（開全部 emulator；先 seed；含 PDF 上傳與 E 庫存流程）
npx firebase emulators:exec --project demo-wms --only auth,firestore,functions,storage "npm run seed && npm run test:smoke"

# 瀏覽器 E2E（會自動 seed；Vite 由 Playwright webServer 啟動）
npm run test:e2e
```

### 3.3 部署 rules／indexes／storage

```bash
firebase deploy --project prod --only firestore:rules,firestore:indexes,storage
```

> Firestore rules／indexes 已於 2026-11-11 部署到 `wms-phase1-prod`。  
> Storage 需先在 Console 按 Get Started（Blaze），否則會回 `Firebase Storage has not been set up`。

### 3.4 Service account（CI 用）

1. Firebase Console → Project settings → Service accounts → Generate new private key。
2. 把 JSON 內容貼到 GitHub repo secret `FIREBASE_SERVICE_ACCOUNT`。
3. **不要**把 JSON commit 進 repo。
4. 若要分 dev／prod，建立兩個 service account，放進 GitHub Environments。

### 3.5 部署 Functions／Hosting

```bash
npm run build
firebase deploy --project dev
```

或使用 GitHub Actions → `deploy` workflow → `workflow_dispatch` → 選 `dev`／`prod`。

- Deploy workflow 會先 `npm run build`，再 `firebase deploy`。
- Functions 已部署：正式環境為 27 支 callable、`asia-east1`、`nodejs22`。Node 20 已於 2026-10-30 退役，若看到 `Runtime Node.js 20 was decommissioned`，請確認 `firebase.json` 為 `nodejs22`。
- Artifact Registry cleanup policy 已設為保留 7 天；可用 `firebase functions:artifacts:setpolicy` 調整。
- Windows 本機的 `firebase.json` predeploy 已改為 `npm --prefix backend run build`，避免 `spawn npm run build -w @wms\functions ENOENT`。
- `generateLabel` 使用 `pdfkit`／`bwip-js`；若部署後回 `Cannot find module 'pdfkit'`，在 `functions` 目錄執行 `npm install --omit=dev` 或把兩個套件改為 tsup bundle。
- 若標籤需顯示中文，設定 Functions 環境變數 `LABEL_FONT_PATH` 指向已打包的 CJK TTF／OTF。

### 3.6 Firestore 備份（建議）

- [ ] 建 Cloud Storage bucket 放 export
- [ ] 用 Cloud Scheduler + `gcloud firestore export` 每日備份（dev 可每週）
- [ ] 設定 retention（例如 7 天）

---

## 4. 部署後驗收

- [x] Hosting 已部署：<https://wms-phase1-prod.web.app>（HTTP 200）
- [x] Firestore rules／indexes 已部署
- [x] Functions（39 支，2026-11-20 含 `listAllowedUsers`／`upsertAllowedUser`）與 Storage rules 已部署
- [x] `seed:real` 已用 service account 完成（6 訂單、2 揀貨單、3 SKU、7 庫位、label PDF）
- [x] Email/Password 登入成功（`packer@wms.local`）
- [x] `allowedUsers` 有該 email，`syncMyRole` 回 role
- [x] Packer 看到自己的 pick list（`PL-20261030-0001`）
- [ ] Google 登入成功（先在 Console 啟用 provider；再用 Manager →「使用者開通」加入自己的 Gmail，見 [`docs/12`](./12-google-login.md)）
- [ ] Packer 看不到別人的 pick list（403）
- [ ] Coordinator 看到 PACKED 訂單
- [x] Packer 產生標籤後可下載 `labels/{packageNo}.pdf`（已驗證 4,367 bytes、`%PDF-`）
- [ ] `confirmHandover` 成功扣庫存（seed 的 DSP-20261030-0001）
- [x] Tracking 用 `TRK-0002` 查到 DSP-20261030-0002（`searchDispatches` callable 已驗證）
- [ ] Staff 在 `/inventory` 完成收貨→上架→盤點
- [ ] Manager 核准盤點與庫存調整
- [ ] `auditLogs` 有對應紀錄
- [ ] 重新整理／重送請求不產生重複資料

---

## 5. Repo 內已準備好的 G 檔案

| 檔案 | 用途 |
| --- | --- |
| `.github/workflows/ci.yml` | PR／main：typecheck、test、build、rules／smoke，另含 Playwright e2e job |
| `.github/workflows/deploy.yml` | 手動 deploy dev／prod |
| `playwright.config.ts`、`tests/e2e/` | 瀏覽器 E2E |
| `tests/integration/smoke.ts` | API smoke（F＋E＋PDF） |
| `.github/pull_request_template.md` | PR checklist |
| `.github/ISSUE_TEMPLATE/feature.yml`、`bug.yml` | Issue 模板 |
| `.github/CODEOWNERS` | 待換成真實帳號 |
| `firebase.json` | Firestore／Storage／Functions／Hosting／emulators |
| `.firebaserc` | `demo-wms`／`wms-dev`／`wms-prod` aliases |
| `database/firestore.rules`、`database/firestore.indexes.json`、`database/storage.rules` | 安全規則與索引 |
| `database/seed/seed.ts` | emulator 種子資料 |
| `tests/rules/database/firestore.rules.test.ts` | rules 測試 |

---

## 6. 常見問題

| 症狀 | 原因 | 解法 |
| --- | --- | --- |
| `firebase deploy` 說 Functions 需要 Blaze | 未升級方案 | 升級 Blaze，設 budget alert |
| `npm run seed` 連不到 Firestore | emulator 未啟動 | 先 `npm run emulators` |
| Google 登入 `auth/unauthorized-domain` | Hosting domain 未加入 authorized domains | Console → Auth → Settings → Authorized domains |
| `syncMyRole` 回 `permission-denied` | `allowedUsers/{email}` 不存在或 inactive | 加 doc，email 用小寫 |
| `permission-denied` 讀 pick list | 查詢沒有帶 `assigneeId == uid` | 前端 query 必須符合 rules |
| Functions 部署失敗 `Cannot find module '@wms/shared'` | workspace 未 bundle | 確認 `functions` build 用 tsup bundle；不要讓 runtime 依賴 workspace symlink |
| Rules test 失敗 `ECONNREFUSED 8080` | Firestore emulator 未啟動 | 用 `firebase emulators:exec` 包住測試 |
| Functions emulator `socket hang up`／`JavaScript heap out of memory` | 上一次 smoke／emulator 的 Node 程序未退出，佔用記憶體 | 先殺掉殘留的 `smoke.ts` Node 程序，再重跑；正常結束應看到 `Script exited successfully` |
| Maps 無地圖 | API key／billing／referrer | 檢查 Maps API、billing、key 限制 |
