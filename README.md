# WMS 倉庫管理系統（Warehouse Management System）

[![CI](https://github.com/chenheungkuen-beep/wms-phase1/actions/workflows/ci.yml/badge.svg)](https://github.com/chenheungkuen-beep/wms-phase1/actions/workflows/ci.yml)

> **課程 Demo（建議路徑，完全免費）**：使用本機 Firebase Emulator，功能完整、不需要 Blaze。  
> `npm run emulators` → `npm run seed` → `npm run dev:web:emulator` → <http://localhost:5173>。操作清單見 [`docs/11-demo-checklist.md`](./docs/11-demo-checklist.md)。  
> **真實 Firebase（已部署）**：`wms-phase1-prod` 已升級 Blaze；Hosting、Firestore rules／indexes、**39 支 Functions（Node.js 22）**、Storage rules 均已部署。  
> `seed:real` 已完成（2026-11-17 重跑，8 訂單／2 揀貨單／3 SKU／7 庫位／7 包裝／4 派送單；label PDF 已上傳）。  
> 2026-11-20 已部署 Google 登入錯誤提示與 Manager「使用者開通」頁（`listAllowedUsers`／`upsertAllowedUser`）；Google provider 仍需在 Firebase Console 啟用（見 [`docs/12`](./docs/12-google-login.md)）。  
> 2026-11-17 已部署客戶物流頁、多角色切換與公司後台（`listMyShipments`、`selectMyRole`、`listCompanyOrders`、`createCompanyOrder` 等），建立 `muclothing@wms.local`（都大衣服公司／MU Clothing，COMPANY_ADMIN）／`multi@wms.local`，把 6 張訂單納入 MU Clothing 公司，並把全倉庫存遷移為 `MU_CLOTHING` 貨主庫存；`ORD-0007`／`ORD-0008` 保留為員工示範資料。  
> 真實網址：<https://wms-phase1-prod.web.app>；`packer@wms.local`、`muclothing@wms.local`、`multi@wms.local`、`customer@wms.local`（密碼 `Dev@12345`）已驗證可登入。公司後台 <https://wms-phase1-prod.web.app/company/orders>、公司庫存 <https://wms-phase1-prod.web.app/company/inventory>；客戶頁 <https://wms-phase1-prod.web.app/customer/shipments> 顯示 `ORD-0005` 待取件（取件碼 `907859`）與 `ORD-0002` 已簽收。香港示範：`ORD-0002` 已簽收（尖沙咀海港城智能櫃 B-08）、`ORD-0003` 運輸中（香港國際機場）、`ORD-0004` 派送中（九龍旺角，取件碼 `156029`）、`ORD-0005` 待取件（中環 IFC 智能櫃 A-12，取件碼 `907859`）；庫存對帳 0 差異。  
> 尚待：在 Firebase Console 啟用 Google provider、GitHub `FIREBASE_SERVICE_ACCOUNT` secret、branch protection、CI／deploy 截圖；詳見 [`docs/06`](./docs/06-g-setup-checklist.md) 與 [`docs/12`](./docs/12-google-login.md)。

本專案是三人團隊的 WMS 課程專案，採用 **React 19 + Firebase（Auth／Firestore／Cloud Functions v2／Storage／Hosting）**，以 npm workspaces 組成 monorepo。

---

## 1. 功能範圍

### 1.1 角色

| 角色 | 主要功能 |
| --- | --- |
| **Packer** | 查看自己被分配的揀貨清單、開始／完成／取消揀貨（含短揀原因）、建立包裝、加入品項、封箱、作廢包裝、產生／下載 PDF 標籤 |
| **Logistics Coordinator** | 查看 PACKED 訂單、建立／取消派送單、分配承運商／車隊、確認交接、配送查詢 |
| **Warehouse Manager** | 營運總覽、派送明細、手動追蹤事件、SKU／庫位主檔、標籤檢視／下載、保留／釋放／庫存對帳、退貨、盤點審批、庫存調整、資料檢視 |
| **Warehouse Staff** | 入庫收貨、上架、盤點、庫存總覽、配送查詢 |
| **Customer** | 我的包裹：京東式物流進度（備貨中／運輸中／派送中／待取件／已簽收）、6 位取件碼、取件地點與物流時間軸 |
| **Company Admin** | 公司後台：查看／追蹤自己公司訂單、建立訂單（自動保留公司庫存＋產生揀貨單，可填客戶 Email 連結客戶頁）、取消未揀貨訂單、公司庫存／入庫／上架／盤點／調整、管理公司子帳號；以 `companyId` 隔離，不能看其他公司或倉庫內部資料 |
| **Company Staff** | 公司後台：與 Company Admin 相同的訂單／物流／公司庫存／建立／取消功能，但不能管理公司使用者 |

> **多角色登入**：同一帳號可被指派多個角色（`allowedUsers.roles[]`）。登入後在頁首「切換角色」即可切換 active role；切換會更新 Firebase custom claims，因此同一時間可用不同帳號／角色在不同瀏覽器分頁登入，互不影響。

### 1.2 納入 MVP

- 單一倉庫；訂單由 seed／匯入提供。
- 揀貨 → 打包 → 標籤（A6 PDF＋Code128／QR）→ 派送 → 交接 → 追蹤的完整主幹。
- E 的庫存：`onHand`／`reserved`／`available`、實體庫位、reservation 建立／釋放／對帳、收貨、上架、盤點審批、庫存調整、異動流水。
- 主檔管理：SKU（條碼／單位／安全庫存）與庫位（區域／走道／容量）。
- Manager 標籤檢視：搜尋 package／訂單／barcode、查看重印次數／列印時間、下載 PDF。
- 派送列表：狀態／車隊／建立日期篩選＋Firestore cursor 分頁。
- 配送地圖：追蹤事件依時間順序編號，藍線連接配送路線並標示方向；點擊 marker 可看狀態／地點／說明／時間，重疊座標會自動散開；派送單詳情頁同步顯示地圖；Manager 新增事件可填經緯度。
- 例外／補償流程：取消揀貨單、取消派送單、作廢 package（OPEN／PACKED／LABELED）、部分／全單退貨。
- Packer 揀貨草稿儲存／恢復；標籤 PDF 含 dispatchNo 與去識別化目的地。
- 客戶物流入口：只顯示 `customerEmail`／`customerUid` 屬於自己的訂單，經 `listMyShipments` callable 回傳簡化里程碑、取件碼與時間軸；支援狀態統計、搜尋（訂單／追蹤編號／取件碼）、篩選數量、詳情 Drawer、配送地圖、承運商／追蹤編號複製與簽收時間；客戶不具任何內部 collection 讀取權限。
- 公司後台：`companies/{companyId}` 租戶、`COMPANY_ADMIN`／`COMPANY_STAFF` 角色、公司訂單列表與物流時間軸、建立訂單（檢查公司可用庫存、保留庫存、按庫位產生揀貨單並指派 Packer；可填客戶 Email 自動連結客戶頁）、取消未揀貨訂單並釋放保留、公司子帳號建立／停用。
- 公司貨主庫存（B）：`inventory/{companyId}__{skuId}`、`inventoryLocations/{companyId}__{skuId}__{loc}`；公司可入庫、上架、盤點、調整、查看庫位與異動；公司訂單只保留自己公司的庫存。倉庫團隊的庫存頁以貨主公司選擇器操作，揀貨／派送／退貨都帶 `companyId`。
- Google 登入與使用者開通：登入頁支援 Google popup；**客戶**以已驗證的 Google Email 首次登入會自助開通為 `CUSTOMER`（`selfProvisioned`），只能看到自己的包裹；**公司／員工角色不可自助**，Manager 後台「使用者開通」可新增／停用 `allowedUsers/{email}`、指派多角色（公司角色需 companyId），現有 Auth 帳號的 custom claims 會即時同步；停用帳號不會被自助重建，並顯示可操作的提示。
- 角色 RBAC（custom claims＋Firestore rules）、多角色帳號切換、交易、樂觀鎖、冪等、稽核紀錄。
- Unit／rules／API smoke／Playwright E2E，以及 GitHub Actions CI。

### 1.3 不納入 Phase 1

- 多倉庫、跨倉調撥、真實承運商 API／GPS、離線 PDA、HazMat／冷鏈、BI 報表、金流。
- 退貨檢驗／報廢、多訂單合併派送、承運商／車隊 CRUD（列為 P1）。

---

## 2. 團隊分工

| 成員 | 負責模組 |
| --- | --- |
| **E** | 登入、使用者與權限、庫存（`InventoryPort`、reservations、入庫／上架／盤點／調整） |
| **F** | 訂單、揀貨、打包、標籤、派送、交接、配送查詢 |
| **G** | GitHub、CI、整合、E2E、Firebase 部署 |

> repo 擁有者：`chenheungkuen-beep`（F）。E／G 的 GitHub 帳號與個人貢獻欄位請於提交前補上。

---

## 3. 技術棧

| 層 | 技術 |
| --- | --- |
| 前端 | React 19、TypeScript、Vite 6、Ant Design 5、TanStack Query 5、React Router 7 |
| 認證 | Firebase Auth（Google ＋ Email／Password；emulator 以模擬 Google 帳號或 email／password） |
| 資料庫 | Cloud Firestore（Native mode） |
| 後端 | Cloud Functions v2（Callable，`asia-east1`，Node.js 22） |
| 儲存 | Cloud Storage（標籤 PDF） |
| 部署 | Firebase Hosting＋GitHub Actions |
| 測試 | Vitest（unit／rules）、API smoke（tsx）、Playwright（E2E） |
| 套件管理 | npm workspaces |

### 3.1 架構

```text
React SPA (Vite)
  │  Firebase SDK（讀 Firestore、呼叫 callable、下載 Storage）
  ▼
Firebase
  ├─ Auth（Google／email）
  ├─ Firestore（orders／packages／dispatchOrders／inventory…）
  ├─ Cloud Functions v2（39 支 callable，Admin SDK 寫入）
  └─ Storage（labels/{packageNo}.pdf）
```

所有 client 寫入都被 Firestore rules 拒絕；狀態機、交易、冪等與稽核都在 callable 內完成。

---

## 4. 目錄結構

```text
packages/shared/       共用 enums、zod schemas、types、error codes
functions/src/
  core/                狀態機、validators、tracking rules（含 unit tests）
  inventory/           InventoryPort + FirestoreInventoryPort + fake
  modules/auth/        syncMyRole
  modules/fulfillment/ 揀貨、打包、標籤 PDF
  modules/dispatch/    派送、分配、交接、取消、搜尋、追蹤事件
  modules/inventory/   收貨、上架、盤點、庫存調整、保留／釋放／對帳
  modules/master-data/ SKU／庫位主檔
  modules/returns/     部分／全單退貨
  shared/              firestore、storage、roles、audit、idempotency、master-data
web/src/
  app/ components/ i18n/ lib/
  features/auth/ fulfillment/ orders/ dispatch/ tracking/ inventory/ masterdata/ labels/ admin/
seed/                  emulator 種子資料
tests/rules/           Firestore rules tests
tests/integration/     API smoke
tests/e2e/             Playwright
firestore.rules / firestore.indexes.json / storage.rules
firebase.json / .firebaserc / playwright.config.ts
```

---

## 5. 快速開始（Firebase Emulator）

### 5.1 需求

- Node.js 22+（`.nvmrc` 設 22；本機測試也用過 24）
- npm 10+
- **Java 21**（Firestore emulator 必要）
- 不需要 Docker、PostgreSQL 或真實 Firebase 專案

### 5.2 啟動

```bash
npm ci
npm run build          # 產生 functions/lib

# 三個 terminal：
npm run emulators        # Auth／Firestore／Functions／Storage
npm run seed             # 重置並建立 demo 資料
npm run dev:web:emulator # http://localhost:5173（讀取 web/.env.emulator）
```

| 服務 | URL |
| --- | --- |
| Web App | <http://localhost:5173> |
| Emulator UI | <http://localhost:4000> |
| Data Inspector（Manager） | <http://localhost:5173/admin/data> |

### 5.3 測試帳號（密碼皆 `Dev@12345`）

| 角色 | Email | 首頁 |
| --- | --- | --- |
| Packer | `packer@wms.local` | `/packer/pick-lists` |
| Coordinator | `coordinator@wms.local` | `/coordinator/orders` |
| Manager | `manager@wms.local` | `/manager/overview` |
| Staff | `staff@wms.local` | `/inventory` |
| Customer | `customer@wms.local` | `/customer/shipments` |
| Company Admin（都大衣服公司／MU Clothing） | `muclothing@wms.local` | `/company/orders` |
| 多角色（Manager＋Coordinator＋Staff） | `multi@wms.local` | 登入後由頁首切換角色 |

> **Emulator 也可以用 Google 登入**：Auth emulator 會彈出模擬 Google 帳號視窗；按「Add new account」，輸入上表任一 seed Email（例如 `manager@wms.local`）即可。Packer 的揀貨單以 seed UID 指派，用模擬 Google 建立的新 UID 會看不到舊揀貨單；示範 Packer 請用 Email／Password 表單，其餘角色兩種方式皆可。詳見 [`docs/12-google-login.md`](./docs/12-google-login.md)。
>
> 真實 Firebase 的 `muclothing@wms.local` 是 **COMPANY_ADMIN**，擁有 6 張香港示範訂單與 3 個 SKU 的貨主庫存（SKU-001 85／5／80、SKU-002 41／3／38、SKU-003 30／0／30），可建立／取消公司訂單、入庫／上架／盤點／調整及管理公司子帳號；`customer@wms.local` 已連結 `ORD-0005`（待取件，取件碼 `907859`）與 `ORD-0002`（已簽收）作為客戶頁示範。

### 5.4 Demo 資料

- `ORD-20261030-0001`：ALLOCATED，`PL-20261030-0001` 可開始揀貨。
- `ORD-20261030-0003`：PACKED、2 個 LABELED package，可建立派送。
- `ORD-20261030-0004`：READY_TO_DISPATCH，`DSP-20261030-0001` 可交接或取消。
- `ORD-20261030-0005`：DISPATCHED／IN_TRANSIT，`TRK-0002` 可查（含地圖座標）。
- `ORD-20261030-0006`：ALLOCATED／`PL-20261030-0002`，可示範取消揀貨單、建立／釋放保留。
- 客戶 Demo（`customer@wms.local`）：`ORD-0003`（備貨中）、`ORD-0004`（備貨中）、`ORD-0005`（派送中，取件碼 `618074`）、`ORD-0007`（待取件，取件碼 `482913`，台北車站智能櫃 A-12）、`ORD-0008`（已簽收）。
- 公司後台 Demo（`muclothing@wms.local`）：Seed 的 8 張訂單都帶 `companyId=MU_CLOTHING`；登入後可在 `/company/orders` 看到公司訂單、建立新訂單（可填客戶 Email 連結客戶頁，自動產生揀貨單給 Packer）、取消未揀貨訂單、在 `/company/users` 建立／停用 COMPANY_STAFF 子帳號，在 `/company/inventory` 管理公司庫存（入庫、上架、盤點、調整、庫位、異動）。
- 使用者開通 Demo：客戶用新 Google Email 登入會自動成為 CUSTOMER（Manager 頁標示「自助開通」）；`manager@wms.local` 在 `/manager/allowed-users` 可新增／停用 Google 或 Email 帳號、指派多角色（公司角色需 `companyId`），儲存後對方以 Google 登入即生效；停用後不能自助恢復，須由 Manager 重新啟用。
- 庫存：SKU-001 100／20、SKU-002 50／12、SKU-003 30／0。
- 主檔：3 個 SKU（含 barcode）、7 個庫位（含 `RECEIVING`／`RETURNS`）。
- Seed 的 5 個 LABELED package 會用同一個 PDF renderer 產生 `labels/{packageNo}.pdf` 並上傳 Storage emulator，Manager 可直接在「標籤檢視」開啟。
- `INB-20261030-0001`（已上架）、`CC-20261030-0001`（PENDING 盤點，可示範審批）。

---

## 6. 常用指令

```bash
npm run typecheck        # shared／functions／web
npm test                 # unit tests（58）
npm run build            # functions（tsup）＋ web（Vite）
npm run test:rules       # 需 emulator；18 tests
npm run test:smoke       # 需 emulator＋seed；F＋E＋PDF＋master data＋例外流程
npm run test:e2e         # emulators:exec＋seed＋Playwright（11 tests）
npm run playwright:install
npm run seed             # 重置 emulator demo 資料
npm run seed:real        # 寫入真實 Firestore（需 service account／ADC）
npm run emulators
npm run dev:web:emulator # 課程 Demo：Emulator 模式（免費）
npm run dev:web          # 真實 Firebase 模式（web/.env）
npm run deploy:dev       # 部署到 wms-phase1-prod（.firebaserc alias）
npm run deploy:prod
```

### 6.1 環境變數

前端複製 `web/.env.example` 為 `web/.env`：

```dotenv
# Emulator：true；真實 Firebase：false
VITE_USE_EMULATOR=false
# 真實環境若要在登入頁顯示 Email/Password 表單
VITE_ENABLE_EMAIL_LOGIN=false

VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_GOOGLE_MAPS_API_KEY=      # 選填；需在 GCP 啟用 Maps JavaScript API；未設時地圖顯示提示
```

目前 `wms-phase1-prod` 的 config 已寫入本機 `web/.env`（該檔被 gitignore）。  
Functions 選填：`LABEL_FONT_PATH`（CJK TTF／OTF，讓 PDF 標籤顯示中文）。

---

## 7. 測試與 CI

| 層級 | 內容 |
| --- | --- |
| Unit | 狀態機（含補償轉換）、validators、tracking rules、inventory／master data schemas、label PDF |
| Rules | Packer／Staff／Manager 讀取邊界、client 寫入拒絕、E collections、主檔、退貨 |
| API smoke | 揀貨→草稿→打包→PDF→派送→交接→搜尋→master data→reserve／release→cancel／void→部分／全單退貨→收貨→上架→盤點→審批→調整 |
| Browser E2E | Packer 揀貨／建立包裝／封箱、Staff 庫存、Coordinator 派送篩選、Manager 主檔／保留／標籤、公司建立訂單、Tracking＋地圖 fallback |

CI（`.github/workflows/ci.yml`）：

- `test` job：typecheck → unit → build → rules＋seed＋smoke（emulator）。
- `e2e` job：build → 安裝 Chromium → `npm run test:e2e`。

---

## 8. 部署

完整步驟見 [`docs/06-g-setup-checklist.md`](./docs/06-g-setup-checklist.md)。目前狀態：

- 專案：`wms-phase1-prod`（Web App、asia-east1 Firestore、Storage 已建立）
- Hosting：<https://wms-phase1-prod.web.app>（已部署）
- 已部署：Firestore rules／indexes、Storage rules、39 支 Functions、`seed:real`、客戶物流／多角色功能、MU Clothing 公司後台（訂單／物流／公司貨主庫存／建立／取消／子帳號）、6 張訂單香港示範（2026-11-17）、Google 登入錯誤提示與 Manager「使用者開通」頁（`listAllowedUsers`／`upsertAllowedUser`，2026-11-20）
- **Google 登入**：前端按鈕、使用者開通頁與 callable 已部署；客戶可自助開通為 CUSTOMER，公司／員工由 Manager 指派。正式專案仍需在 Firebase Console → Authentication → Sign-in method **啟用 Google provider**（2026-11-20 檢查仍為 `OPERATION_NOT_ALLOWED`），步驟見 [`docs/12-google-login.md`](./docs/12-google-login.md)。
- 待完成（GitHub 設定）：
  1. 產生 service account JSON → GitHub secret `FIREBASE_SERVICE_ACCOUNT`。
  2. Branch protection、collaborators、CODEOWNERS。

> `web/.env` 已指向 `wms-phase1-prod`；本機 `npm run dev` 也可用真實 Firebase（`VITE_USE_EMULATOR=false`）。

---

## 9. 文件索引

| 文件 | 內容 |
| --- | --- |
| [`docs/05-f-firebase-blueprint.md`](./docs/05-f-firebase-blueprint.md) | Firebase 資料模型、callable 契約、交易規則 |
| [`docs/06-g-setup-checklist.md`](./docs/06-g-setup-checklist.md) | GitHub／Firebase／部署 checklist |
| [`docs/07-f-implementation-status.md`](./docs/07-f-implementation-status.md) | 實作狀態、測試結果、待辦 |
| [`docs/08-user-guide.md`](./docs/08-user-guide.md) | 使用者手冊（含 E 庫存作業） |
| [`docs/09-database-guide.md`](./docs/09-database-guide.md) | Firestore collections／查詢／交易 |
| [`docs/10-logbook.md`](./docs/10-logbook.md) | E／F／G 開發 Logbook |
| [`docs/11-demo-checklist.md`](./docs/11-demo-checklist.md) | 課程 Demo 操作清單（Emulator 模式） |
| [`docs/12-google-login.md`](./docs/12-google-login.md) | Google 登入、Emulator 模擬帳號、正式環境啟用、使用者開通 |
| [`docs/WMS使用手冊-倉庫團隊-公司-客戶.docx`](./docs/WMS使用手冊-倉庫團隊-公司-客戶.docx) | Word 使用手冊：倉庫團隊／MU Clothing 公司後台／客戶 |
| [`docs/WMS使用指南-客戶-倉庫內部-公司.docx`](./docs/WMS使用指南-客戶-倉庫內部-公司.docx) | Word 使用指南：客戶／倉庫內部／公司（含公司庫存 B） |
| [`docs/01`](./docs/01-tech-stack.md)–[`docs/04`](./docs/04-f-module-blueprint.md) | 歷史文件（NestJS 版），已加註取代說明 |

---

## 10. Git 工作流

- `main` 隨時可 Demo；feature branch → PR → squash merge。
- Conventional Commits（`feat:`、`fix:`、`chore:`、`docs:`）。
- PR 需通過 CI（`test`＋`e2e`）與 1 approval。
- 詳細規範見 [`docs/02`](./docs/02-repo-structure-and-git-workflow.md)。

---

## 11. 已知限制

- 正式環境已部署 37 支 Functions，`seed:real` 已於 2026-11-17 重跑；同日完成客戶物流／多角色、MU Clothing 公司後台（訂單／物流／公司貨主庫存／建立／取消／子帳號）、6 張訂單綁定與香港物流示範。
- 退貨支援部分退貨；退貨檢驗／報廢流程留待後續。
- 取消／作廢為 MVP 補償流程；已交接後不可取消派送單（只能走退貨）。
- `reconcileInventory` 會一次讀取 inventory／locations／reservations，資料量大時需分批。
- 入庫／上架／盤點／調整會驗證 `skus`／`locations` 主檔；舊資料需先跑 seed 或補主檔。
- Branch protection、CODEOWNERS 真實帳號仍待 G／組員完成。
- Google Maps 需 `VITE_GOOGLE_MAPS_API_KEY`，且該 key 所屬專案要啟用 Maps JavaScript API／billing；授權失敗時頁面會顯示可讀提示。
- PDF 標籤預設字型只有 Latin；中文需 `LABEL_FONT_PATH`。
- Firestore 沒有 JOIN／full-text search；查詢以精確條件為主。
- App Check、rate limit、備份屬後續階段。
