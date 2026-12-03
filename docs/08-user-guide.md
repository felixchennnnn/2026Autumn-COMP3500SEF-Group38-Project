# 08 — WMS 系統使用手冊（User Guide）

> 對象：組員、Demo 觀眾、接手的開發者。  
> 版本：2026-11-12（React + Firebase 版）  
> 目前狀態：**主流程、E 庫存作業、主檔、reservation、例外流程與標籤檢視已完成**；Packer 揀貨／打包／PDF 標籤／取消／作廢、Coordinator 建立／取消派送／列表篩選、Manager 主檔／標籤／保留／對帳／退貨、Staff 入庫／上架／盤點／調整均可用。完整流程已由 smoke 與 Playwright E2E 驗證。

---

## 1. 系統簡介

WMS（Warehouse Management System，倉庫管理系統）包含四個角色：

| 角色 / Role | 中文 | English | 目前可用功能 |
| --- | --- | --- | --- |
| Packer | 揀貨員 | Packer | 登入、揀貨清單、開始／完成／取消揀貨、打包、封箱、作廢包裝、PDF 標籤下載／列印、配送查詢 |
| Logistics Coordinator | 物流協調員 | Logistics Coordinator | 登入、PACKED 訂單、建立／取消派送、分配承運商／車隊、確認交接、配送查詢 |
| Warehouse Manager | 倉庫經理 | Warehouse Manager | 登入、營運總覽、派送明細、追蹤事件、SKU／庫位主檔、標籤檢視、保留／釋放／庫存對帳、退貨、盤點審批、庫存調整 |
| Warehouse Staff | 倉庫員工 | Warehouse Staff | 登入、入庫收貨、上架、盤點、庫存總覽、配送查詢 |

> 完整的「揀貨 → 打包 → 標籤 → 建立派送 → 分配 → 交接 → 查詢」流程已由後端 callable、`tests/integration/smoke.ts` 與前端 UI 接上；限制見 §10。

---

## 2. 啟動系統

### 2.1 前置需求

| 工具 | 版本 | 備註 |
| --- | --- | --- |
| Node.js | 20+ | `.nvmrc` 設 20 |
| npm | 10+ | 使用 `npm ci` |
| **Java** | **21** | Firestore emulator 需要；Java 17 不夠 |
| 瀏覽器 | Chrome／Edge／Firefox | 支援現代瀏覽器 |

不需要 Docker、PostgreSQL 或真的 Firebase 專案；本機使用 Firebase Emulator Suite 的假 project `demo-wms`。

### 2.2 第一次啟動

```bash
cd "C:\Users\HUGO\Downloads\WMS-Phase1"

npm ci

# 三個 terminal 分別執行：
npm run emulators        # terminal 1；需要 Java 21
npm run seed             # terminal 2；第一次或要重置資料時
npm run dev:web:emulator # terminal 3；讀 frontend/.env.emulator
```

### 2.3 開啟

| 服務 | URL | 用途 |
| --- | --- | --- |
| Web App | <http://localhost:5173/> | 主要操作介面 |
| Firebase Emulator UI | <http://localhost:4000/> | 官方英文介面；看 Auth／Functions／Storage |
| 資料檢視（我們的 App） | <http://localhost:5173/admin/data> | Manager 專用；Firestore 中英資料檢視 |

> 本機 Demo 請用 `npm run dev:web:emulator`（Emulator 模式）；`npm run dev:web` 會讀 `frontend/.env` 連真實 Firebase。

---

## 3. 登入與語言切換

### 3.1 測試帳號

| 角色 | Email | Password |
| --- | --- | --- |
| Packer | `packer@wms.local` | `Dev@12345` |
| Coordinator | `coordinator@wms.local` | `Dev@12345` |
| Manager | `manager@wms.local` | `Dev@12345` |
| Staff | `staff@wms.local` | `Dev@12345` |

- **Emulator 支援模擬 Google 登入**：按「使用 Google 登入」→ 在彈窗按 **Add new account** → 輸入上表任一個 Email（例如 `manager@wms.local`）→ Sign in。模擬帳號只存在本機 Emulator。
- Packer 的揀貨單以 seed UID 指派，用 Google 新建的 UID 會看不到舊揀貨單；示範 Packer 請用登入頁下方的 **Email／Password** 表單。
- 正式環境的 Google 登入需在 Firebase Console 啟用 provider。**客戶**用已驗證的 Google Email 首次登入會自動開通為 CUSTOMER；**公司／員工**須由 Manager 在「使用者開通」加入 Email 並指派角色。見 [`docs/12`](./12-google-login.md)。

### 3.2 語言切換

- 登入頁右上角：**中文 / English**
- 登入後 App header：**中文 / English**
- 選擇存在 `localStorage` 的 `wms.language`，重新整理仍保留
- 狀態標籤會一起翻譯（例如 `PACKED` → 已打包 / Packed）

---

## 4. Packer 使用流程（已實作部分）

1. 用 `packer@wms.local` / `Dev@12345` 登入。
2. 左側選單 → **我的揀貨清單 / My Pick Lists**。
3. 看到指派給自己的揀貨單，例如：
   - `PL-20261030-0001`（訂單 `ORD-20261030-0001`）
   - 狀態 `已指派 / Assigned`
4. 按 **開始揀貨 / Start Picking**：
   - 揀貨單狀態 → `進行中 / In Progress`
   - 訂單狀態 → `PICKING`
5. 按 **完成揀貨 / Complete Picking**，逐行輸入實際揀貨數量：
   - 未揀足會自動計算短揀，必須選擇短揀原因（缺貨、損壞、遺失、庫位無貨、其他）
   - 送出後揀貨單 → `已完成 / Completed`，訂單 → `PICKED`
   - 可按 **儲存草稿 / Save Draft** 保存目前輸入；下次開啟會自動載入，完成或取消時清除。
6. 按 **前往打包 / Go to Packing** 進入打包頁。
7. 若需要中止，對 `ASSIGNED`／`IN_PROGRESS` 的揀貨單按 **取消揀貨單 / Cancel Pick List**，必須填原因；`PICKING` 的訂單會回到 `ALLOCATED`。

### 4.1 打包與標籤

1. 在打包頁按 **建立包裝 / Create Package**（可填備註）。
2. 對 `OPEN` 包裝按 **加入品項 / Add Items**，輸入各品項要放入的數量；累計不可超過已揀數量。
3. 按 **封箱 / Seal**；封箱後不可再加入品項。
4. 對 `PACKED` 包裝按 **產生標籤 / Generate Label**：
   - 後端以 PDFKit 產生 A6 PDF（Code128 條碼＋QR），上傳到 `labels/{packageNo}.pdf`。
   - 在標籤視窗按 **下載 PDF / Download PDF** 取得正式標籤；**列印標籤 / Print Label** 仍保留為瀏覽器列印備份。
   - 重印會遞增 `reprintCount`，PDF 內容相同但 footer 會記錄重印次數。
   - 標籤包含 packageNo、orderNo、dispatchNo（若已有）、去識別化目的地、客戶、件數、Code128＋QR。
5. 當所有已揀品項都封箱後，訂單狀態會自動變成 `PACKED`，Coordinator 即可建立派送。
6. 若包裝有誤，可對 `OPEN`／`PACKED`／`LABELED` 包裝按 **作廢包裝 / Void Package**（必須填原因）：
   - 系統會扣回 `packagedQty`／`packedQty`，必要時訂單回到 `PICKED`。
   - 已標籤的包裝會刪除 label doc 與 Storage PDF；若包裝在有效派送單中則不可作廢。

---

## 5. Coordinator 使用流程

1. 用 `coordinator@wms.local` / `Dev@12345` 登入。
2. 左側選單 → **待派送訂單 / Orders to Dispatch**。
3. 看到 `PACKED` 訂單，例如 `ORD-20261030-0003`（客戶 `Customer C`）。
4. 按 **建立派送 / Create Dispatch**：
   - 系統會列出此訂單所有 `LABELED` 包裝（MVP 必須全部納入）
   - 可選擇承運商與車隊（也可稍後分配）、取件時間、追蹤編號
   - 送出後建立派送單並進入明細頁
5. 在派送明細頁：
   - `CREATED`：分配承運商／車隊
   - `ASSIGNED`：輸入收貨人並 **確認交接**（可勾選差異並填寫說明）
   - `CREATED`／`ASSIGNED`：可 **取消派送單 / Cancel Dispatch**（必須填原因）；系統會釋放 package lock、`activeDispatchByOrder`，訂單回到 `PACKED`，包裝可重新派送。
6. 左側選單 → **派送單 / Dispatch Orders** 可查看全部派送單與狀態。
7. 派送單列表支援：
   - **狀態 / Status** 篩選
   - **車隊 / Fleet** 篩選
   - **建立日期 / Created At** 區間
   - Firestore cursor **載入更多 / Load more**（每次 20 筆）
   - **清除篩選 / Clear filters**

---

## 6. 配送查詢（所有 F 角色）

1. 左側選單 → **配送查詢 / Delivery Tracking**。
2. 輸入以下任一條件：

| 欄位 | 範例 |
| --- | --- |
| 派送單號 / Dispatch No. | `DSP-20261030-0002` |
| 訂單編號 / Order No. | `ORD-20261030-0005` |
| 追蹤編號 / Tracking No. | `TRK-0002` |

3. 按 **查詢 / Search**。
4. 表格會顯示派送單號、訂單編號、狀態、承運商、車牌、追蹤編號、交接時間。
5. 按 **時間軸 / Timeline** 開啟詳情 drawer，可看包裝清單、完整配送事件時間軸與配送地圖。

> 這是精確查詢，不支援全文搜尋或模糊搜尋。  
> 地圖 marker 依時間順序編號，藍線連接配送路線並標示方向；點擊 marker 可看狀態、地點、說明、時間與來源。相同座標的事件會自動散開，避免互相遮蓋。  
> 地圖需要 `frontend/.env` 的 `VITE_GOOGLE_MAPS_API_KEY`，且 key 所屬 GCP 專案要啟用 Maps JavaScript API／billing；未設定或授權失敗時會顯示提示，時間軸仍正常。只有帶 `lat`／`lng` 的追蹤事件會標在地圖上。  
> 派送單詳情頁（`/coordinator/dispatch-orders/:dispatchNo`）也顯示同一張地圖；Manager 在「新增追蹤事件」可選填緯度／經度，兩者需同時填寫。

---

## 7. Manager 使用流程

### 7.1 營運總覽

- 左側選單 → **營運總覽 / Operations Overview**
- 顯示即時統計：待派送訂單、進行中派送、今日已交接
- 按 **重新整理 / Refresh** 更新
- Manager 也可在派送明細頁新增追蹤事件（`PICKED_UP`、`IN_TRANSIT`、`OUT_FOR_DELIVERY`、`DELIVERED`、`EXCEPTION`、`RETURNED`）

### 7.2 Firestore 資料檢視（中英）

- 左側選單 → **資料檢視 / Data Inspector**
- 或直接開 <http://localhost:5173/admin/data>
- 只有 **Manager** 可以看（Firestore rules 限制）

| 頁籤 | 內容 |
| --- | --- |
| 訂單 / Orders | 訂單狀態、客戶、短揀、版本；展開看 `items` |
| 揀貨單 / Pick Lists | 指派對象、狀態、版本；展開看 `items` |
| 包裝 / Packages | 包裝狀態、備註、封箱時間；展開看 `items` |
| 派送單 / Dispatch Orders | 承運商、車牌、追蹤編號；展開看 `packages`、`trackingEvents` |
| 追蹤事件 / Tracking Events | 所有派送的追蹤事件 |
| 承運商 / Carriers | 承運商 master data |
| 車隊 / Fleets | 車隊、司機、啟用狀態 |
| 交接紀錄 / Handovers | 收貨人、交接時間、差異 |
| SKU 主檔 / SKUs | SKU、名稱、條碼、啟用狀態 |
| 庫位主檔 / Locations | 庫位、區域、走道、容量 |
| 退貨紀錄 / Returns | 派送單、訂單、退貨庫位、原因、時間 |
| 稽核紀錄 / Audit Logs | 動作、實體、操作角色 |

- 每頁有 **重新整理 / Refresh**
- 展開列可看子集合與 **原始 JSON / Raw JSON**
- 最多顯示 100 筆

### 7.3 官方 Emulator UI

- <http://localhost:4000/>
- 看 Authentication 測試帳號、Functions logs、Storage
- 官方 UI 是英文；需要中文可用 Edge／Chrome 右鍵翻譯

---

### 7.4 主檔管理（Manager）

- 左側選單 → **主檔管理 / Master Data**（`/manager/master-data`）
- **SKU** 頁籤：SKU、名稱、條碼、單位、安全庫存、啟用狀態；可新增／編輯／停用。
- **庫位** 頁籤：庫位代碼、區域、走道、容量、啟用狀態；可新增／編輯／停用。
- 所有寫入走 `upsertSku`／`upsertLocation`，有 version 鎖與 barcode 唯一檢查。
- 入庫／上架／盤點／調整只接受啟用中的 SKU 與庫位；新 SKU 需先在這裡建立。

### 7.5 庫存作業（Warehouse Staff／Manager）

Staff 登入後首頁是 **庫存作業 / Inventory Operations**（`/inventory`），Manager 也可從左側選單進入。

| 頁籤 | 操作 |
| --- | --- |
| 庫存總覽 / Overview | 看 `inventory` 的 onHand／reserved／available 與各庫位 `inventoryLocations` 數量 |
| 入庫收貨 / Inbound | 收貨單號（自動帶入）、SKU、數量、供應商、落點（預設 `RECEIVING`）；送出後 onHand 增加並寫 `stockMovements` |
| 上架 / Put-away | 選擇仍有剩餘量的收貨單，輸入數量與目標庫位；來源 `RECEIVING` 減少、目標庫位增加 |
| 盤點 / Cycle Count | 輸入盤點單號、SKU、庫位、實盤數量；建立 PENDING 盤點單，不動庫存 |
| 庫存調整 / Adjustment | 只有 Manager 可見；輸入正負調整量、原因與可選庫位，直接調整 onHand |
| 保留作業 / Reservations | 看 ACTIVE／CONSUMED／RELEASED；Manager 可對訂單建立／釋放保留 |
| 庫存對帳 / Reconciliation | 只有 Manager 可見；比對 reserved／available 與 ACTIVE reservations、庫位總量與 onHand |
| 異動紀錄 / Movements | 最近 40 筆 INBOUND／PUT_AWAY／RESERVATION／RESERVATION_RELEASE／DISPATCH／RETURN／ADJUSTMENT |

- Manager 在盤點頁籤對 PENDING 單按 **核准 / Approve**：差額寫入 onHand 與庫位；按 **駁回 / Reject** 必須填原因。
- 收貨單號與調整單號都有冪等保護：相同單號重送不會重複加庫存。
- 盤點核准與庫存調整會阻擋 `available < 0`（`onHand < reserved`）。
- 對帳的「套用修正」只修 `reserved`／`available`；`onHand` 與庫位差異只報告，需人工盤點／調整。
- Seed 已提供 `INB-20261030-0001`（已上架）與 `CC-20261030-0001`（PENDING，可直接示範審批）。
- 保留示範：`ORD-20261030-0006` 尚無 reservation，可在保留頁籤建立後再釋放。

### 7.6 退貨（Manager）

- 派送單明細頁在 `HANDED_OVER`／`IN_TRANSIT`／`DELIVERED`／`EXCEPTION` 時顯示 **建立退貨 / Create Return**。
- 選退貨庫位、填原因（可加備註）→ 系統把該派送單所有 package 品項回補 onHand 與庫位，寫 `RETURN` movement。
- 支援 **部分退貨**：逐 SKU 輸入本次退貨量，系統以累計已退量防止超退。
- 每筆退貨建立 `returns/{returnNo}`；只有全部派送數量都退完，派送單與訂單才會轉 `RETURNED`。
- 退貨紀錄表會列出每次退貨的品項、庫位、原因、部分／全部狀態。

### 7.7 標籤檢視（Manager）

- 左側選單 → **標籤檢視 / Package Labels**（`/manager/labels`）
- 列出所有 `labels/{packageNo}`：包裝、訂單、barcode、包裝狀態、重印次數、列印時間、派送單。
- 可用 package／訂單／barcode 搜尋。
- 按 **開啟 PDF / Open PDF** 以 Storage 下載 URL 開啟正式 A6 PDF；若 label 尚未產生 PDF 或檔案不存在會提示。
- Packer 仍從打包頁產生／重印；Manager 此頁為唯讀檢視。

### 7.8 使用者開通（Manager）

- 左側選單 → **使用者開通 / User Access**（`/manager/allowed-users`）
- 列出所有可登入的 `allowedUsers/{email}`：Email、名稱、角色、公司、啟用狀態、更新時間。
- **客戶自助開通**：客戶第一次用已驗證的 Google 帳號登入時，系統會自動建立 `CUSTOMER`，此頁會出現該帳號並標示 **自助開通 / Self-service**；不需事先新增。
- **公司／員工帳號**：必須由 Manager 在此新增並指派角色，自助登入只會得到 CUSTOMER。
- **新增使用者**：
  - Email 必須與對方的 Google 帳號完全相同（不分大小寫），建立後不可修改。
  - 可多選角色；第一個角色是預設角色，對方登入後可在頁首切換。
  - 選 `COMPANY_ADMIN`／`COMPANY_STAFF` 時必須填 `companyId`（例如 `MU_CLOTHING`）。
  - 儲存後對方用「使用 Google 登入」即可進入；已存在的 Auth 帳號會即時更新 custom claims。
- **停用**：關閉「允許登入」→ 清除 claims、停用 Auth 帳號、撤銷 refresh token；重新開啟即可恢復。停用的客戶不能再次自助開通。
- 管理員不能停用自己或移除自己的 `WAREHOUSE_MANAGER` 角色。
- 完整說明與正式環境 provider 啟用步驟見 [`docs/12`](./12-google-login.md)。

---

## 8. 完整流程 Demo（API Level）

UI 與後端 callable 都已可用；用 smoke test 可一鍵展示 F＋E 完整流程：

```bash
# 需先啟動 emulators，並在另一個 terminal：
npm run test:smoke
```

它會依序執行：

1. Packer 開始揀貨
2. 完成揀貨（含短揀 `DAMAGED`）
3. 建立 package → 加入品項 → 封箱 → 產生 PDF 標籤並從 Storage 下載驗證
4. Coordinator 建立派送單（Idempotency-Key 重送只回同一張）
5. 確認交接 → 庫存扣減（含 reservation 驗證）→ 訂單 `DISPATCHED`
6. Tracking 查詢
7. 重複交接 → `HANDOVER_ALREADY_COMPLETED`
8. Manager：建立 SKU／庫位主檔 → `reserveOrder`／`releaseReservation` → 取消派送單 → 部分／全單退貨
9. Packer：取消揀貨單 → 作廢 package
10. Staff 收貨（含新 SKU）→ 上架 → 送出盤點
11. Manager 核准盤點 → 庫存調整 → 驗證 onHand

執行後資料會被改動；要重置：

```bash
npm run seed
```

---

## 9. 測試與重置

```bash
npm run typecheck
npm test
npm run test:rules      # 需 emulator；16 tests
npm run test:smoke      # 需 emulator + seed；F＋E＋PDF＋主檔＋草稿＋例外
npm run test:e2e        # emulators:exec + seed + Playwright（5 tests）
npm run seed            # 重置 demo 資料
```

- `test:rules`：Firestore rules 16 項測試（含 Staff 庫存／配送／主檔讀取、Packer 草稿、client 寫入拒絕）
- `test:smoke`：完整 API 流程（PDF、master data、reserve／release、cancel／void／return、收貨／上架／盤點／調整）
- `test:e2e`：Packer、Staff 庫存、Coordinator 派送列表篩選、Manager 主檔／保留／標籤、Tracking＋地圖 fallback
- `seed`：重建 6 張訂單、2 張揀貨單、3 SKU／7 庫位、5 個 package、2 張派送單、庫存／reservation／收貨／盤點與測試帳號

---

## 10. 目前限制（Important）

| 項目 | 狀態 |
| --- | --- |
| Packer 完成揀貨表單 | 已接 UI |
| Pack 頁（建立包裝／加入品項／封箱） | 已接 UI |
| 標籤 PDF 產生／Storage 上傳 | ✅ 已完成；含 dispatchNo／目的地，可下載正式 PDF |
| 標籤中文字型 | 預設 Helvetica 僅 Latin；需設 `LABEL_FONT_PATH` 才顯示中文客戶名 |
| Coordinator 建立派送 wizard | 已接 UI |
| 分配承運商／車隊 UI | 已接 UI |
| 確認交接 UI | 已接 UI |
| Tracking 詳情／時間軸 | 已接 UI |
| Google Maps | ✅ 程式完成；需設 `VITE_GOOGLE_MAPS_API_KEY` |
| Manager 營運統計 | 已接 Firestore count |
| E 庫存作業 UI／API | ✅ 收貨、上架、盤點審批、調整、異動、保留、對帳 |
| SKU／庫位主檔 | ✅ Manager 可新增／編輯／停用；入庫前需先建立 |
| 取消／作廢／退貨 | ✅ 取消揀貨、取消派送、作廢 package、部分／全單退貨 |
| 揀貨草稿 | ✅ 儲存／恢復；完成或取消時清除 |
| 退貨檢驗／報廢 | ❌ 留待後續 |
| Google 登入（emulator） | ✅ 支援模擬帳號；Add new account 後輸入 seed Email |
| Google 登入（正式） | 需 Console 啟用 provider；客戶可自助成為 CUSTOMER，公司／員工由 Manager 開通 |
| 真 Firebase 部署 | ✅ 已部署；P1 新增 callable／使用者開通頁需重新 deploy，見 `docs/12` |
| 主檔缺失的舊資料 | 入庫／上架會回 `SKU_NOT_FOUND`／`LOCATION_NOT_FOUND`；重跑 seed 或補主檔 |
| 對帳資料量 | 一次讀取全部 inventory／locations／reservations；大量資料需分批 |
| Offline PDA | MVP 不支援 |
| 生產環境安全 | App Check／rate limit／backup 尚未做 |

---

## 11. 常見問題

| 症狀 | 原因 | 解法 |
| --- | --- | --- |
| 登入後空白／401 | Emulator 未啟動 | 確認 `npm run emulators` 正在跑 |
| `auth/unauthorized-domain` | 真 Google 登入 domain 未授權 | Console → Auth → Authorized domains |
| 登入後顯示「此帳號目前無法登入」 | `allowedUsers/{email}` 已停用（`active=false`）；新客戶正常會自助開通 | Manager →「使用者開通」重新啟用；停用帳號不會自助重建 |
| 新客戶登入後直接到「我的包裹」 | 客戶自助開通成功（CUSTOMER） | 正常；公司／員工請由 Manager 指派角色 |
| 顯示「Email 尚未驗證」 | 沒有 `allowedUsers` 且 Email 未驗證 | 客戶改用 Google 登入或先完成 Email 驗證 |
| Google 按鈕顯示「尚未啟用」 | 正式專案未啟用 provider | Console → Authentication → Sign-in method → Google；見 `docs/12` |
| `/admin/data` 403 | 不是 Manager | 用 `manager@wms.local` 登入 |
| 頁面看不到新功能 | 瀏覽器 cache | Ctrl + F5 |
| Firestore emulator 啟動失敗 | Java 不是 21 | 安裝 JDK 21，設 `JAVA_HOME` |
| `socket hang up`／heap OOM | 殘留的 smoke／emulator Node 程序 | 關掉舊程序後重跑 |
| Port 5173／4000 被佔用 | 舊的 dev server／emulator | 關掉舊 terminal 或程序 |
| Emulator UI 不是中文 | 官方 UI 只有英文 | 用 `/admin/data` 或瀏覽器翻譯 |
| 標籤 PDF 中文變空白／方塊 | 預設字型只有 Latin | 設定 `LABEL_FONT_PATH` 指向 CJK TTF／OTF |
| 地圖顯示「未設定 API key」 | `VITE_GOOGLE_MAPS_API_KEY` 為空 | 建 Maps JavaScript API key 並填入 `frontend/.env`；不影響時間軸 |
| 地圖顯示 Oops!／「Google Maps 驗證失敗」 | key 無效、Maps JavaScript API 未啟用、未開 billing 或 referrer 不允許 | 到 GCP Console 啟用 Maps JavaScript API、確認 billing 與 key 的 HTTP referrer 限制；不影響時間軸 |
| `test:e2e` 說找不到瀏覽器 | 未安裝 Chromium | `npm run playwright:install` |
| Staff 看不到庫存選單 | 帳號角色不是 Staff／Manager | 用 `staff@wms.local` 或 `manager@wms.local` |

---

## 12. 快速參考

```text
Web App:        http://localhost:5173/
Data Inspector: http://localhost:5173/admin/data   (Manager only)
Emulator UI:    http://localhost:4000/
Functions:      http://localhost:5001
Firestore:      localhost:8080
Auth:           localhost:9099
Storage:        localhost:9199
```

測試帳號密碼統一：`Dev@12345`
