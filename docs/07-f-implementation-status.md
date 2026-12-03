# 07 — 實作狀態（E／F／G，2026-11-12）

> **2026-12-03 分工對照（9 人）**：A = Liu Ya Tao（Team Leader + F.2）、B = Yim Pak Him（需求）、C = Liu Yizhen（架構）、D = LO Hong Chun（資料）、E = Chang Ruining（登入／庫存）、F = Chen Heung Keun（F.1 後端／訂單／追蹤）、G = Lai Ching Lam（GitHub／CI／部署）、H = Liu Yueyuan（測試用例）、I = Chan Yat Fung（Bug／回歸）。本文件原有的 E／F／G 是舊模組標籤；完整分配與邊界見 [`14-contribution-plan.md`](./14-contribution-plan.md)。

> 本文件說明 repo 內已完成哪些程式、驗證結果，以及仍屬外部設定的項目。  
> 實作依據：[`05-f-firebase-blueprint.md`](./05-f-firebase-blueprint.md)。  
> 狀態：**M0–M7＋P1 補強程式與本機驗證完成**；真實 Firebase／GitHub 部署設定仍待 G 以實際帳號完成（見 §3）。

---

## 1. 已完成功能

### 1.1 共用與後端

| 區域 | 檔案 | 狀態 |
| --- | --- | --- |
| Shared enums／status／error codes | `shared/src/` | ✅ |
| zod request schemas（含 E 庫存、地圖座標） | `shared/src/schemas.ts` | ✅ |
| 狀態機（order／pick list／package／dispatch／tracking） | `backend/src/core/*-state.ts` | ✅ |
| 數量／車隊／discrepancy／盤點驗證 | `backend/src/core/validators.ts`、`inventory-schemas.spec.ts` | ✅ |
| 單元測試 | `backend/src/**/*.spec.ts` | ✅ 47 tests |
| InventoryPort 契約＋正式 Firestore 實作 | `backend/src/inventory/` | ✅ onHand／reserved／available、reservations、bin balances、movements、短揀釋放 |
| SKU／庫位主檔 | `backend/src/modules/master-data/`、`frontend/src/features/masterdata/` | ✅ Manager CRUD、版本鎖、barcode 唯一 |
| Reservation 生命週期 | `backend/src/modules/inventory/reservation.functions.ts` | ✅ reserve／release／reconcile |
| 例外／補償流程 | pick-list／package／dispatch／returns modules | ✅ cancel pick／cancel dispatch／void package／部分退貨 |
| 揀貨草稿 | `savePickListDraft`、`PickListPage.tsx` | ✅ 儲存／恢復／完成或取消時清除 |
| 標籤 PDF 欄位 | `label-pdf.ts`、`generateLabel`、seed | ✅ dispatchNo／去識別化目的地 |
| Firestore rules／indexes／Storage rules | 根目錄 | ✅ rules 16 tests |
| React shell／登入／role routing | `frontend/src/` | ✅ |
| Packer 揀貨＋完成表單 | `frontend/src/features/fulfillment/PickListPage.tsx` | ✅ |
| Pack 頁＋**正式標籤 PDF** | `PackPage.tsx`、`backend/src/modules/fulfillment/label-pdf.ts` | ✅ PDFKit＋Code128＋QR，上傳 Storage，可下載 |
| Coordinator 建立派送／分配／交接 | `frontend/src/features/dispatch/` | ✅ |
| 派送列表篩選＋cursor 分頁 | `DispatchListPage.tsx`、`database/firestore.indexes.json` | ✅ 狀態／車隊／建立日期 |
| **Manager 標籤檢視** | `frontend/src/features/labels/LabelViewerPage.tsx` | ✅ 搜尋、重印次數、列印時間、下載 PDF |
| Tracking 精確搜尋＋時間軸＋**Google Maps（有 key 時）** | `TrackingPage.tsx`、`components/TrackingMap.tsx` | ✅ 編號 marker／路線＋方向箭頭／InfoWindow／重疊座標散開；派送單詳情頁同地圖；無 key 或授權失敗顯示提示，不影響時間軸 |
| **E 庫存作業頁** | `frontend/src/features/inventory/InventoryPage.tsx` | ✅ 總覽／入庫／上架／盤點審批／調整／異動 |
| Manager overview／Data Inspector | `frontend/src/features/orders/`、`features/admin/` | ✅ |
| Seed（含 reservations／locations／收貨／盤點） | `database/seed/seed.ts` | ✅ |
| API-level smoke（F＋E＋PDF 下載） | `tests/integration/smoke.ts` | ✅ 全流程通過 |
| Playwright 瀏覽器 E2E | `tests/e2e/`、`playwright.config.ts` | ✅ 5 tests |
| CI／deploy／PR／issue templates | `.github/` | ✅ 含 e2e job |

### 1.2 Callable 清單（27 支）

| Callable | 角色 | 狀態 |
| --- | --- | --- |
| `syncMyRole` | 已登入使用者 | ✅ |
| `startPickList`／`completePickList` | Packer | ✅ |
| `cancelPickList` | Packer | ✅ ASSIGNED／IN_PROGRESS → CANCELLED，PICKING 回 ALLOCATED |
| `savePickListDraft` | Packer | ✅ 儲存／覆寫自己的揀貨草稿；完成／取消時刪除 |
| `createPackage`／`addPackageItems`／`sealPackage` | Packer | ✅ |
| `voidPackage` | Packer | ✅ OPEN／PACKED／LABELED → VOID，釋放數量、刪標籤 |
| `generateLabel` | Packer | ✅ PDF＋Storage（`pdfPending: false`） |
| `createDispatch`／`assignCarrierFleet`／`confirmHandover` | Coordinator | ✅ 冪等、版本鎖、reservation 驗證 |
| `cancelDispatch` | Coordinator／Manager | ✅ 交接前取消、釋放 package lock、訂單回 PACKED |
| `searchDispatches` | Coordinator／Manager／Packer／Staff | ✅ 空字串欄位相容 |
| `addTrackingEvent` | Manager | ✅ 時間順序、狀態語意、座標、外部事件冪等 |
| `createReturn` | Manager | ✅ 部分／全單退貨、累計已退量、全部退完才 RETURNED |
| `receiveInbound` | Staff／Manager | ✅ 收貨＋movement，receiptNo 冪等、SKU／庫位主檔驗證 |
| `putAway` | Staff／Manager | ✅ 收貨剩餘量、來源／目標庫位、主檔驗證 |
| `submitCycleCount` | Staff／Manager | ✅ PENDING，不動庫存 |
| `approveCycleCount` | Manager | ✅ 核准才調整 onHand／庫位，阻擋 available < 0 |
| `adjustStock` | Manager | ✅ 正負調整、可同步庫位、adjustmentId 冪等、阻擋 available < 0 |
| `upsertSku`／`upsertLocation` | Manager | ✅ 主檔建立／更新、version 鎖、barcode 唯一 |
| `reserveOrder`／`releaseReservation` | Manager | ✅ 保留建立／釋放、庫存 available 檢查 |
| `reconcileInventory` | Manager | ✅ 對帳 reserved／available／庫位，可套用修正 |

---

## 2. 本機啟動與驗證

```bash
npm ci
npm run build            # functions + web

# Emulator 模式（frontend/.env.emulator；課程 Demo 建議）
npm run emulators        # terminal 1
npm run seed             # terminal 2
npm run dev:web:emulator # terminal 3 -> http://localhost:5173

# 真實 Firebase 模式（frontend/.env: VITE_USE_EMULATOR=false）
npm run dev:web          # 直接連 wms-phase1-prod
```

測試帳號（seed，密碼皆 `Dev@12345`）：

| 角色 | Email | 首頁 |
| --- | --- | --- |
| Packer | `packer@wms.local` | `/packer/pick-lists` |
| Coordinator | `coordinator@wms.local` | `/coordinator/orders` |
| Manager | `manager@wms.local` | `/manager/overview` |
| Staff | `staff@wms.local` | `/inventory` |

Demo 資料：

- `ORD-20261030-0001`：ALLOCATED，`PL-20261030-0001` 可開始揀貨。
- `ORD-20261030-0003`：PACKED，2 個 LABELED package，可建立派送。
- `ORD-20261030-0004`：READY_TO_DISPATCH，`DSP-20261030-0001` ASSIGNED，可交接或取消。
- `ORD-20261030-0005`：DISPATCHED／IN_TRANSIT，`TRK-0002` 可查詢（含 Taipei Hub 座標）。
- `ORD-20261030-0006`：ALLOCATED，`PL-20261030-0002` 可示範取消揀貨單；Manager 可保留／釋放。
- 庫存：`SKU-001` 100／20、`SKU-002` 50／12、`SKU-003` 30／0（onHand／reserved）。
- 主檔：3 個 SKU（含 barcode）、7 個庫位（`RECEIVING`、`RETURNS`、LOC-A1…LOC-C1）。
- Seed 的 5 個 LABELED package 會產生 `labels/{packageNo}.pdf` 並上傳 Storage emulator，供 Manager 標籤檢視下載。
- 庫位量：`LOC-A1` 60、`LOC-A2` 40、`LOC-B1` 30、`LOC-B2` 20、`LOC-C1` 30。
- E 示範：`INB-20261030-0001`（已上架）、`CC-20261030-0001`（PENDING，可審批）。

指令：

```bash
npm run typecheck        # shared／functions／web
npm test                 # 64 unit tests
npm run build            # functions + web
npm run test:rules       # 需 emulator；16 tests
npm run test:smoke       # 需 emulator + seed；F＋E＋PDF＋master data＋例外流程＋使用者開通
npm run test:e2e         # emulators:exec＋seed＋Playwright（17 tests）
```

2026-11-20 實測結果：

| 項目 | 結果 |
| --- | --- |
| `npm run typecheck` | 三個 workspace 通過 |
| `npm test` | 8 files／64 tests passed（含 `upsertAllowedUser` schema） |
| `npm run build` | 成功 |
| `npm run test:rules` | 18／18 passed（2026-11-20） |
| `npm run test:smoke` | 原流程＋Manager `listAllowedUsers`／`upsertAllowedUser`（新增、停用、自我降權阻擋）全綠 |
| `npm run test:e2e` | 17／17 passed（原 15＋invalid-email 與 dispatched-package 回歸 2） |

---

## 3. 仍待外部設定的項目（程式已完成）

### 3.1 G — 真實 Firebase／GitHub

- [x] 建立真實 Firebase 專案 `wms-phase1-prod` 與 Web App `WMS Web`。
- [x] 建立 `asia-east1` Firestore Native database，部署 rules／indexes。
- [x] 設定 `.firebaserc`（`default`／`dev`／`prod` → `wms-phase1-prod`）。
- [x] 寫入 `frontend/.env` 真實 SDK config（`VITE_USE_EMULATOR=false`、`VITE_ENABLE_EMAIL_LOGIN=true`）。
- [x] 首次 Hosting 部署：<https://wms-phase1-prod.web.app>
- [x] 升級 Blaze（Functions／Storage 已可部署）。
- [ ] Authentication：Email/Password 已啟用；**Google provider 尚未啟用**（2026-11-20 實測 `createAuthUri` 回 `OPERATION_NOT_ALLOWED`；請在 Console 啟用，步驟見 [`docs/12`](./12-google-login.md)）。
- [x] Google 登入 UI、錯誤提示、Emulator 模擬 Google 登入驗證；Manager「使用者開通」頁與 `listAllowedUsers`／`upsertAllowedUser`（2026-11-20 完成並部署；正式站以 `manager@wms.local` 驗證頁面可載入）。
- [x] 客戶自助開通：`syncMyRole` 在無 `allowedUsers` 且 Email 已驗證時自動建立 CUSTOMER（`selfProvisioned`）；公司／員工角色仍只能由 Manager 指派；停用帳號不能自助重建（2026-11-20 完成並部署）。
- [x] Storage：bucket 已建立，`database/storage.rules` 已部署。
- [x] `firebase deploy --only functions,storage`：17 支 Functions（nodejs22）＋ Storage rules 成功。
- [x] P1 新增 callable 已部署；正式環境共 27 支 Functions。
- [x] `npm run seed:real` 已完成（2026-11-12）：4 帳號、6 訂單、2 揀貨單、3 SKU、7 庫位、5 packages、2 dispatches、label PDF。
- [x] 真實 Hosting 登入驗證：`packer@wms.local` 成功看到 `PL-20261030-0001`。
- [x] 真實 callable 驗證：`searchDispatches` 查到 `TRK-0002`。
- [x] 真實 PDF 驗證：`generateLabel` 產生 4,367 bytes PDF，Storage 下載回傳 `%PDF-`。
- [ ] Service account → GitHub secret `FIREBASE_SERVICE_ACCOUNT`。
- [ ] Branch protection、collaborators、CODEOWNERS 真實帳號（目前 `@felixchennnnn`）。
- [x] README 已改為現行 Firebase 版本，移除 `{{ORG}}`／`{{REPO}}`／`{{TEAM}}` 佔位。
- [ ] 個人 logbook 由各成員自行提交；本 repo 不保存個人 logbook 或模板（見 `docs/14-contribution-plan.md`）。
- [ ] CI 綠燈與 deploy 截圖由 G 保存（不放入 repo）。

> 專案／Hosting／Firestore rules 已完成；正式環境已部署 39 支 Functions、rules／indexes，`seed:real` 已完成。程式與 workflow 已就緒（`.github/workflows/ci.yml`、`deploy.yml`、`docs/06`）。

### 3.2 執行期選項

- **Google Maps**：程式已完成；需在 `frontend/.env` 設 `VITE_GOOGLE_MAPS_API_KEY`，並在 GCP 專案啟用 Maps JavaScript API（含 billing）才會顯示地圖。未設定或授權失敗時顯示提示並保留時間軸；Manager 新增追蹤事件可選填經緯度。
- **標籤 PDF 中文字型**：預設 Helvetica 只含 Latin。若客戶名稱含中文，部署時設 `LABEL_FONT_PATH` 指向 TTF／OTF（例如 Noto Sans TC），並把字型檔一併打包。
- **Cloud Functions 依賴**：`pdfkit`／`bwip-js` 目前由 tsup external，部署時確認 `functions` 的 `node_modules` 或 npm install 能解析這兩個套件（見 §5 風險）。

### 3.3 刻意留待後續（非 Phase 1 阻擋項）

- 退貨檢驗／報廢、多訂單合併派送、承運商／車隊 CRUD。
- 真實承運商 webhook／GPS、電子簽章、離線 PDA、HazMat／冷鏈。
- App Check、rate limit、備份、營運 BI。
- 已交接後取消派送單（目前只能走退貨）；已交付訂單的重新派送。

---

## 4. 檔案地圖（更新後）

```text
shared/src/
  roles.ts / statuses.ts / types.ts / schemas.ts / errors.ts

backend/src/
  core/                     state machines + tracking + validators + tests
  inventory/                InventoryPort + Firestore implementation + fake
  modules/auth/             syncMyRole
  modules/fulfillment/      pick list（含 cancel）, package（含 void）, label-pdf
  modules/dispatch/         dispatch / assign / handover / cancel / search / tracking
  modules/inventory/        receiveInbound / putAway / cycleCount / adjustStock /
                            reserveOrder / releaseReservation / reconcileInventory
  modules/master-data/       upsertSku / upsertLocation
  modules/returns/           createReturn
  shared/                   firestore, storage, roles, appError, idempotency, audit, master-data

frontend/src/
  app/ components/ i18n/ lib/
  features/auth/ fulfillment/ orders/ dispatch/ tracking/ inventory/ masterdata/ labels/ admin/

database/firestore.rules / database/firestore.indexes.json / database/storage.rules
database/seed/seed.ts
tests/rules/ tests/integration/ tests/e2e/
.github/workflows/ci.yml, deploy.yml
playwright.config.ts
```

---

## 5. 已知風險

- **主檔先行**：`receiveInbound`／`putAway`／`submitCycleCount`／`adjustStock` 現在會驗證 `skus`／`locations`；舊資料需先跑 `npm run seed`（或 `seed:real`）建立主檔，否則會回 `SKU_NOT_FOUND`／`LOCATION_NOT_FOUND`。
- **對帳交易大小**：`reconcileInventory` 一次讀取全部 inventory／locations／ACTIVE reservations；資料量大時需改成逐 SKU 或分批。
- **部分退貨**：`createReturn` 以 `returnNo` 為 idempotency key；累計已退量不可超過派送量，全部退完才把派送單／訂單轉 `RETURNED`。退貨檢驗／報廢尚未支援。
- **Functions 部署與 monorepo**：functions 以 tsup 打包 `shared` 與 zod；`firebase-admin`、`firebase-functions`、`pdfkit`、`bwip-js` 為 external。若部署出現 `Cannot find module`，先確認 `backend/lib/index.js` 與 functions 的 `node_modules`。
- **Firestore rules 查詢限制**：前端 query 必須帶符合 rules 的 filter；新增 collection 已同步 rules 與 indexes。
- **Transaction read-before-write**：`planConsume`／`assertReservation` 只讀，`applyConsume` 只寫；新增 E callable 亦遵守。
- **500-doc transaction 上限**：目前 demo 資料量小；大量品項需分批。
- **成本欄位**：Packer 可讀 `orders`；成本只放 `orderCosts`（Manager only）。
- **Offline PDA**：不在 MVP；Firestore offline cache 不等於完整離線同步。
- **Storage emulator**：functions emulator 下會自動把 `STORAGE_EMULATOR_HOST` 設為 `localhost:9199`；正式環境改用預設 bucket。
- **角色資料是唯一事實來源**：`allowedUsers` 決定登入角色，`syncMyRole` 每次登入重寫 custom claims；不可移除／停用最後一個啟用中的 `PACKER`（`LAST_PACKER_ROLE`），否則公司訂單會因 `NO_PACKER_AVAILABLE` 無法建立。正式環境若已發生，修復步驟見 `docs/13-h-test-response.md`。
