# 10 — WMS Phase 1 開發 Logbook（E／F／G）

> **2026-12-03 結構重構**：本文日誌內部分路徑（`web/`、`functions/`、`packages/shared/`、`seed/`）為重構前寫法；現行結構為 `frontend/`、`backend/`、`shared/`、`database/`、`tests/`。

> 專案：Warehouse Management System（WMS）Phase 1  
> 團隊：E（登入／使用者／庫存）、F（訂單／揀貨／打包／派送／追蹤）、G（GitHub／CI／整合／部署）  
> 期間：2026-10-06 ～ 2026-11-15  
> 本版：2026-11-11  
> 依據：`README.md`、`docs/01`–`09`、repo 原始碼、git 紀錄與 2026-11-11 本機測試結果  
> 2026-11-11 補充：完成標籤 PDF、Google Maps（需 key）、Playwright E2E、E 庫存作業模組、CI e2e job 與文件更新；實測 typecheck／unit／build／rules／smoke／E2E 全綠。**E／G 的個人日期、工時與簽名仍待本人確認，未以推測填入。**

---

## 0. 填寫與提交說明

1. 每則記錄以「日期／負責人／目標／完成內容／證據／決策／問題／待辦」為單位，不要只貼 commit 清單。
2. 本文件依 repo 現況與 docs/01–09 整理。**E、G 的實際投入日期、工時、個人遭遇的問題，請本人確認後補上**；標記 `[E 補]`／`[G 補]` 的欄位不要空白提交。
3. 只寫真正做過的事。尚未完成的功能（標籤 PDF、Google Maps、Playwright E2E、真實 Firebase 部署、E 的正式庫存模組）一律放在「待辦／限制」，不要寫成已完成。
4. 目前 git 只有 3 個 commit，作者都是 `chenheungkuen-beep`。若課程要求個人貢獻證據，提交前請由 G 補上各人的 branch／commit／PR，或在條目中附 PR 連結。**Logbook 不能單獨取代 git 紀錄。**
5. 截圖、CI run、Demo 錄影請放在 `docs/logbook-assets/` 或雲端連結，條目內引用。
6. 若課程要求第一人稱，請把「完成」改寫成「我完成了……」；本文件目前用中性敘述，方便三人共用。

---

## 1. 團隊分工與範圍

| 成員 | 負責模組 | 主要交付 | 本階段狀態 |
| --- | --- | --- | --- |
| **E** | 登入、使用者與權限、庫存 | 角色與 RBAC、`allowedUsers`、`InventoryPort`、庫存餘額／流水／保留／扣減 | 正式庫存模組與 UI 完成（入庫／上架／盤點審批／調整） |
| **F** | 訂單、揀貨、打包、派送、配送查詢 | 狀態機、27 支 callable、14 個頁面、seed、smoke、E2E、文件 | 主流程、PDF、Maps、E2E、主檔、reservation、例外流程、標籤檢視、草稿、部分退貨完成 |
| **G** | GitHub、CI、整合、部署 | repo 規範、CI、deploy workflow、Firebase 設定、契約測試 | 專案／Hosting／Firestore rules 已部署；Functions／Storage／Auth 待 Blaze |

### 1.1 不在本階段範圍

- 多倉庫、跨倉調撥。
- 真實承運商 API、GPS 即時追蹤、電子簽章硬體。
- 離線 PDA 完整同步（SRS 2.3.3）。
- HazMat／冷鏈溫控（SRS §4）。
- 營運 BI、複雜報表、金流／發票。

---

## 2. 里程碑與目前狀態

| 里程碑 | 目標日期 | 內容 | 狀態 | 證據 |
| --- | --- | --- | --- | --- |
| **M0 基礎** | 10/30–10/31 | monorepo、shared、狀態機、validators、rules、seed、CI | ✅ | commit `5287b0b`、docs/07 |
| **M1 讀取** | 11/02 | React auth、role routing、orders／pick lists 查詢 | ✅ 程式完成 | `web/src/`、docs/07 |
| **M2 揀貨** | 11/05 | `startPickList`／`completePickList`、Packer 頁面 | ✅ 程式完成 | `pick-list.functions.ts`、`PickListPage.tsx` |
| **M3 打包標籤** | 11/07 | package／seal／label；PDF＋Storage | ✅ | `PackPage.tsx`、`label-pdf.ts`、`generateLabel` |
| **M4 派送** | 11/10 | create dispatch、assign carrier／fleet | ✅ | `dispatch.functions.ts` |
| **M5 交接** | 11/12 | `confirmHandover`＋reservation＋inventory | ✅ | `tests/integration/smoke.ts` |
| **M6 追蹤** | 11/13 | timeline／search／Maps（需 key） | ✅ | `TrackingPage.tsx`、`TrackingMap.tsx` |
| **M7 整合** | 11/15 | E2E、demo、README／Logbook、部署 | 🟡 本機完成；Hosting／rules 已部署，Functions 待 Blaze | `tests/e2e/`、<https://wms-phase1-prod.web.app> |

> 狀態依 `docs/07-f-implementation-status.md`（2026-10-31）。提交前請重跑測試並更新本表。

---

## 3. 個人貢獻摘要

| 成員 | 主要檔案 | 規模（TS／TSX） | 完成度 |
| --- | --- | --- | --- |
| **E** | `functions/src/modules/auth/`、`functions/src/inventory/`、`functions/src/modules/inventory/`、`web/src/features/inventory/`、`packages/shared/src/roles.ts`、rules、seed | 約 1,100 行（auth／inventory／E callables＋UI） | 正式模組、UI 與測試完成 |
| **F** | `functions/src/core/`、`functions/src/modules/`、`web/src/`、`packages/shared/src/`、`seed/`、`tests/integration`、`tests/e2e` | 約 8,500 行、70 個檔案 | 主流程、PDF、Maps、E2E 完成 |
| **G** | `.github/`、`firebase.json`、`.firebaserc`、`firestore.rules`、`firestore.indexes.json`、`storage.rules`、`docs/06`、`playwright.config.ts` | 設定檔與 workflow 為主 | repo／CI／E2E 完成；真實部署待本人操作 |

> F 的數字包含共用 `packages/shared`、前端、seed 與測試；E 的 `FirestoreInventoryPort` 目前是 F 寫的參考實作，正式模組由 E 替換。

---

## 4. E — 登入、使用者與權限、庫存

### 4.1 範圍

- 四種角色的權限模型與 Firestore rules。
- Google 登入後的角色同步（`allowedUsers` → custom claim）。
- 與 F 的 `InventoryPort` 契約。
- 庫存餘額、流水、保留、交接扣減的資料模型與參考實作。
- **不負責**：訂單、揀貨、打包、派送、追蹤（F）。

### 4.2 日誌

#### 2026-10-30 ｜ 角色與權限模型

- **目標**：定義四個角色與可存取範圍，讓 Firestore rules、callable 與前端 route 使用同一套角色。
- **完成內容**：
  - 在 `packages/shared/src/roles.ts` 定義 `WAREHOUSE_MANAGER`、`WAREHOUSE_STAFF`、`PACKER`、`LOGISTICS_COORDINATOR`。
  - 以 `allowedUsers/{email}` 作為登入白名單；只有 Admin SDK 可讀寫，client 一律拒絕。
  - `syncMyRole` callable：驗證 Google email、檢查 `active`、設定 custom claim `role`、同步 `users/{uid}`。
  - `firestore.rules` 以 `request.auth.token.role` 判斷讀取權限；所有 client 寫入一律 `false`。
- **檔案／證據**：
  - `packages/shared/src/roles.ts`
  - `functions/src/modules/auth/sync-role.functions.ts`
  - `firestore.rules`
  - `seed/seed.ts`（`allowedUsers` 四個測試帳號）
- **決策／理由**：
  - 用 custom claim 而不是每次查 Firestore：rules 可直接讀 token，少一次 `get()`，延遲與成本較低。
  - 代價：角色變更後 client 必須 refresh token／重新登入。
  - `allowedUsers` 只由 Admin SDK 維護，避免使用者自行提權。
- **問題與解法**：
  - Firebase Auth emulator 不支援真正的 Google popup → 本機改用 email／password 測試帳號；dev／prod 才用 Google 登入。
  - Emulator 的測試帳號密碼統一為 `Dev@12345`，僅供本機 Demo。
- **待辦**：
  - 確認 `syncMyRole` 是 E 本人實作，或由 F 的 scaffold 接手後 review／改寫；若為接手，條目要照實寫「接手／驗證」。
  - 真實 Google OAuth consent、test users、authorized domains 由 G 設定。
- **工時**：`[E 補]`

#### 2026-10-30 ｜ InventoryPort 契約（E × F）

- **目標**：讓 F 的 `confirmHandover` 能與 E 的庫存模組在**同一個 Firestore transaction** 內扣庫存，避免超賣與重複交接。
- **完成內容**：
  - 定義 `ConsumeInput`：`dispatchNo`、`orderNo`、`items[{ skuId, qty }]`；F 已按 `skuId` 彙總。
  - 定義 `ConsumePlan`（branded type）與 `InventoryPort`：
    - `planConsume(tx, input)`：只做 `tx.get`，回傳待寫入的 plan。
    - `applyConsume(tx, plan)`：只做 `tx.update`／`tx.set`。
    - `assertReservation(tx, orderNo)`：選用，交接前驗證保留。
  - 寫入 docs/05 §6：E 的實作不得另開 transaction、不得呼叫另一支 Cloud Function。
  - 不變量：`available = onHand - reserved >= 0`；不足時丟 `INSUFFICIENT_AVAILABLE_STOCK`。
- **檔案／證據**：
  - `functions/src/inventory/inventory.port.ts`
  - `docs/05-f-firebase-blueprint.md` §6
- **決策／理由**：
  - 把「讀」與「寫」拆成 plan／apply，符合 Firestore transaction 必須先讀後寫的限制。
  - 扣減時點選在**交接確認**，不是揀貨：貨物離開倉庫才減少 on-hand。
  - `assertReservation` 先設為 optional，讓 F 可以在 E 的 reservation collection 尚未完成時先開發。
- **問題與解法**：
  - F 的 `items` 可能包含重複 SKU（同一 SKU 出现在多個 package）→ 契約要求 F 先彙總；E 的實作仍應自行加總以防禦。
  - 多個 package 扣同一 SKU 時，必須在同一 transaction 內完成，否則會出現負庫存。
- **待辦**：
  - `assertReservation` 目前是 no-op；等 E 建 `reservations` collection 後補驗證。
  - 正式模組要保留 `planConsume`／`applyConsume` 契約，不能改簽名。
- **工時**：`[E 補]`

#### 2026-10-31 ｜ 參考實作、fake 與 seed

- **目標**：在 E 的正式模組完成前，先讓 F 的交接流程可以開發與測試。
- **完成內容**：
  - `FirestoreInventoryPort`：讀寫 `inventory/{skuId}`（`onHand`、`reserved`、`available`），扣減時寫 `stockMovements`。
  - `FakeInventoryPort`：in-memory 假庫存，供 unit test 與 UI 開發。
  - `functions/src/inventory/index.ts` 的 `inventoryPort` 綁定；E 之後只要替換這個 binding。
  - seed：`SKU-001` 100／20、`SKU-002` 50／10、`SKU-003` 30／5（onHand／reserved）。
- **檔案／證據**：
  - `functions/src/inventory/firestore-inventory.ts`
  - `functions/src/inventory/fake-inventory.ts`
  - `functions/src/inventory/index.ts`
  - `seed/seed.ts`
- **決策／理由**：
  - 參考實作刻意放在同一個 functions codebase，避免 F 呼叫另一支 Function 造成非原子操作。
  - `FakeInventoryPort` 讓 F 的 unit test 不依賴 emulator。
- **問題與解法**：
  - Firestore 沒有 SQL 的 row lock；改用 transaction 內的 read／write 與版本欄位處理併發。
  - transaction 有 500 doc 上限；MVP 包裝品項少，暫不分批。
- **待辦**：
  - E 替換 `FirestoreInventoryPort` 為正式模組；若資料模型不同，需同步 seed 與 docs/09。
  - 補 `stockMovements` 的查詢／對帳測試。
- **工時**：`[E 補]`

#### 2026-11-04 ｜ 現況盤點

- **完成內容**：
  - 依 `docs/07` §3.2 盤點 E 的缺口。
  - 確認目前 repo 只有契約、參考實作與 fake，沒有 E 的正式庫存模組與 UI。
- **目前缺口**：
  - 入庫接收（inbound receiving）、上架（put-away）。
  - 盤點（cycle count）、庫存調整（stock adjustment）與審批。
  - `reservations` collection 與 `assertReservation` 實作。
  - E 專屬前端頁面（目前只有 F 的 Data Inspector 可看資料）。
  - E 的 unit／integration tests。
- **下一步**：
  - 先替換 `inventoryPort` binding，維持契約不變。
  - 補 reservation 驗證與入庫／上架 API。
  - 與 F 跑一次完整的 handover smoke，確認扣減與 rollback。
- **工時**：`[E 補]`

#### 2026-11-11 ｜ 正式庫存模組、reservation 與庫存作業 UI

- **目標**：把 E 從「契約＋參考實作」補成正式模組，讓 SRS 3.1 的入庫／上架／盤點／調整可 Demo。
- **完成內容**：
  - `FirestoreInventoryPort` 補上 `reservations/{orderNo}` 驗證與 `inventoryLocations` 實體庫位；交接時 `assertReservation` → `planConsume` → `applyConsume` 同一 transaction，並把 reservation 標為 `CONSUMED`。
  - `planConsume` 依庫位代碼排序扣減 bin balance，維持 `sum(locations.qty) = onHand` 的不變量；`available = onHand - reserved`。
  - 新增 5 支 callable：`receiveInbound`、`putAway`、`submitCycleCount`、`approveCycleCount`、`adjustStock`；含 receiptNo／adjustmentId 冪等、盤點 version 鎖、audit log、stockMovements。
  - 新增 `web/src/features/inventory/InventoryPage.tsx`：庫存總覽、入庫、上架、盤點、Manager 核准／駁回、庫存調整、異動紀錄；Staff 首頁改為 `/inventory`。
  - `firestore.rules`／`firestore.indexes.json` 補 inventory／locations／movements／receipts／counts／adjustments／reservations；seed 補庫位、reservation、示範收貨與待審批盤點。
- **檔案／證據**：
  - `functions/src/inventory/firestore-inventory.ts`、`inventory.port.ts`
  - `functions/src/modules/inventory/inventory.functions.ts`
  - `web/src/features/inventory/InventoryPage.tsx`、`web/src/app/App.tsx`、`web/src/lib/roles.ts`
  - `firestore.rules`、`firestore.indexes.json`、`seed/seed.ts`
  - `functions/src/core/inventory-schemas.spec.ts`（6 tests）
  - `tests/integration/smoke.ts`（收貨→上架→盤點→核准→調整）
  - `tests/rules/firestore.rules.test.ts`（10 tests，含 Staff 庫存權限）
- **決策／理由**：
  - 維持 `planConsume`／`applyConsume` 契約不改簽名，F 的 `confirmHandover` 不需重寫。
  - 盤點只建立 PENDING，Manager 核准才動庫存，符合「盤點與調整需審批」。
  - 手動調整可選庫位，避免 onHand 與 bin balance 漂移。
  - 收貨／調整以業務單號做冪等，重送不重複加庫存。
- **問題與解法**：
  - 舊 seed 只有 `inventory.reserved`，沒有 reservation 明細 → 補 `reservations/{orderNo}`，交接前驗證 ACTIVE。
  - 舊資料沒有庫位 → seed 建立 `LOC-A1`／`A2`／`B1`／`B2`／`C1`，並讓總和等於 onHand。
  - bin balance 讓 transaction 讀取數增加 → demo 資料量小，暫不分批；大量資料需改資料模型。
- **待辦**：
  - 採購單（PO）對應、收貨差異、多階審批、庫存報表屬 Phase 2。
  - 個人日期／工時與簽名待 E 本人確認。
- **工時**：`[E 補]`

### 4.3 E 的決策紀錄

| # | 決策 | 理由 | 影響 |
| --- | --- | --- | --- |
| E-1 | 角色用 Firebase custom claim | rules 可直接讀 token，成本低 | 角色變更要 refresh token |
| E-2 | `allowedUsers` 只由 Admin SDK 維護 | 防止使用者自行提權 | 新增帳號要走 seed／後台 |
| E-3 | 庫存扣減在交接時 | 貨物離倉才減少 on-hand | F 的 handover 必須呼叫 InventoryPort |
| E-4 | plan／apply 分離 | 符合 Firestore 先讀後寫 | E 的實作不得 nested transaction |
| E-5 | 先提供參考實作與 fake | 不阻塞 F 開發 | 正式模組上線前，資料模型可能調整 |

### 4.4 E 的風險與待辦

- [x] 正式 inventory 模組（`FirestoreInventoryPort` 已完成 onHand／reserved／available／locations）。
- [x] `reservations` collection 與 `assertReservation`。
- [x] 入庫、上架、盤點、庫存調整。
- [x] E 的 UI 與測試（InventoryPage、6 個 schema tests、rules tests、smoke）。
- [x] 與 F 的 handover 整合測試（含 reservation 驗證；庫存不足 rollback 由 transaction 保證）。
- [x] `docs/09-database-guide.md` 已更新 inventory／locations／reservations／receipts／counts 欄位。
- [ ] 個人日期、工時與截圖待 E 本人補齊。

### 4.5 E 的證據清單

- `packages/shared/src/roles.ts`
- `functions/src/modules/auth/sync-role.functions.ts`
- `functions/src/inventory/inventory.port.ts`
- `functions/src/inventory/firestore-inventory.ts`
- `functions/src/inventory/fake-inventory.ts`
- `functions/src/inventory/index.ts`
- `functions/src/modules/inventory/inventory.functions.ts`
- `web/src/features/inventory/InventoryPage.tsx`
- `functions/src/core/inventory-schemas.spec.ts`
- `firestore.rules`、`firestore.indexes.json`
- `seed/seed.ts`
- `tests/integration/smoke.ts`、`tests/rules/firestore.rules.test.ts`
- `docs/05` §6、`docs/07`、`docs/08` §7.5、`docs/09`

---

## 5. F — 訂單、揀貨、打包、派送、配送查詢

### 5.1 範圍

- 訂單查詢與狀態（訂單由 seed 提供，F 不負責建立）。
- 揀貨清單：Packer 查看、開始、完成（含短揀原因）。
- 打包與標籤：建立 package、加入品項、封箱、產生／重印標籤。
- 派送單：建立、查詢、分配承運商與車隊、確認交接。
- 配送查詢：依派送單／訂單／追蹤編號查時間軸。
- 上述模組的 RBAC、交易、冪等、稽核與測試。

### 5.2 日誌

#### 2026-10-30 ｜ 技術棧切換：NestJS／PostgreSQL → React + Firebase

- **目標**：在課程時間內完成可 Demo 的 WMS，不依賴 Docker／PostgreSQL。
- **完成內容**：
  - 決定改用 React 19 + Vite + Ant Design + Firebase Auth（Google）＋ Firestore ＋ Cloud Functions v2 ＋ Storage ＋ Hosting。
  - 以 Firebase Emulator Suite 作為本機開發與 CI 環境（`demo-wms`）。
  - 重寫 `README.md` 的 Firebase 版說明，新增 `docs/05-f-firebase-blueprint.md`。
  - 保留舊 NestJS／PostgreSQL 章節作為歷史參考，避免文件瞬間失效。
- **檔案／證據**：
  - `README.md`（2026-10-30 更新）
  - `docs/05-f-firebase-blueprint.md`
  - `firebase.json`、`.firebaserc`
- **決策／理由**：
  - 課程環境不需要 Docker；Firebase 提供 Auth、DB、Functions、Hosting 一次到位。
  - Emulator 可離線開發，CI 不需要 Blaze 或真實專案。
  - 代價：callable 不是 REST；Firestore 沒有 JOIN；transaction 有 500 doc 上限；有 vendor lock-in。
- **問題與解法**：
  - 原本 docs/01–04 的 SQL schema 不能直接翻成 Firestore → 以 docs/05 為新依據，舊文件標示歷史參考。
  - SRS 2.3.1 要求 RESTful API → MVP 先用 callable；若評分硬性要求 REST，再加 `onRequest` wrapper。
- **待辦**：
  - docs/01–04 尚未全面改寫；提交前至少加註「已被 docs/05 取代」。
- **工時**：`[F 補]`

#### 2026-10-30 ｜ 需求、狀態機與 shared schema

- **目標**：把 SRS 的 WMS 需求收斂成可實作的用例、狀態機與共用型別。
- **完成內容**：
  - 六個用例：訂單查詢、揀貨、打包標籤、建立派送、分配承運商／車隊、確認交接＋配送查詢。
  - 角色權限矩陣：Packer、Logistics Coordinator、Warehouse Manager、Warehouse Staff。
  - 四個狀態機：order、pick list、package、dispatch，含合法轉換表。
  - `packages/shared/src/`：roles、statuses、types、schemas（zod）、errors。
  - `functions/src/core/`：state machine 與 validators（短揀、over-pack、fleet/carrier、交接差異、同訂單／同包裝檢查）。
- **檔案／證據**：
  - `docs/04-f-module-blueprint.md`、`docs/05`
  - `packages/shared/src/statuses.ts`、`roles.ts`、`schemas.ts`、`types.ts`、`errors.ts`
  - `functions/src/core/state-machine.spec.ts`（8 tests）
  - `functions/src/core/validators.spec.ts`（15 tests）
- **決策／理由**：
  - 允許短揀但必須填原因（`SHORTAGE_REASONS`），避免整單卡死。
  - 一張派送單對一張訂單，降低狀態機與交易複雜度。
  - 庫存扣減在交接，揀貨只做保留。
  - 訂單由 seed／匯入提供，MVP 不做建立訂單。
  - 承運商／車隊用 seed master data，MVP 不做 CRUD。
- **問題與解法**：
  - Firestore 沒有 JOIN → 訂單、items、pickLists、packages 適度 denormalize；搜尋用精確查詢＋index。
  - 狀態機若只寫在前端會被繞過 → 後端 callable 一律再驗一次。
- **待辦**：
  - 短揀原因的前端表單已接；其他 P1 狀態（cancel／return）未做。
  - 多訂單合併派送留 P1。
- **工時**：`[F 補]`

#### 2026-10-30 ｜ 後端 callable 實作

- **目標**：完成 F 模組的 11 支 callable，含交易、版本鎖、冪等與稽核。
- **完成內容**：
  - 揀貨：`startPickList`、`completePickList`（transaction、version、短揀驗證、order items 彙總）。
  - 打包：`createPackage`、`addPackageItems`、`sealPackage`、`generateLabel`（counter 產生 packageNo、over-pack 防護、order PACKED 判斷）。
  - 派送：`createDispatch`（Idempotency-Key、package locks、active dispatch lock）、`assignCarrierFleet`（version＋carrier/fleet 驗證）、`confirmHandover`（transaction＋inventory plan/apply＋exactly once）、`searchDispatches`（精確搜尋、Packer 欄位最小化）、`addTrackingEvent`（基本狀態轉換）。
  - 共用：`audit`、`idempotency`、`map-domain-errors`、`version`、`roles`。
- **檔案／證據**：
  - `functions/src/modules/fulfillment/pick-list.functions.ts`（227 行）
  - `functions/src/modules/fulfillment/package.functions.ts`（370 行）
  - `functions/src/modules/dispatch/dispatch.functions.ts`（549 行）
  - `functions/src/shared/`（118 行）
- **決策／理由**：
  - 所有 mutation 走 callable，client 不直接寫 Firestore；rules 全部 `write: false`。
  - 冪等：`idempotencyKeys`＋unique key，避免重送產生重複派送。
  - 併發：`version` 樂觀鎖；package lock 防止同一包裝被兩張派送單佔用。
  - 稽核：重要動作寫 `auditLogs`。
- **問題與解法**：
  - `generateLabel` 目前只寫 metadata，`pdfUrl` 回 `null`；正式 PDF 需要 `pdfkit`／`bwip-js`＋Storage 上傳 → 目前前端用瀏覽器列印版。
  - `addTrackingEvent` 只做基本狀態轉換，P1 再補完整 timeline 規則。
  - Firestore transaction 500 doc 上限 → MVP 包裝品項少，暫不處理。
- **待辦**：
  - 標籤 PDF 與 Storage 上傳。
  - `addTrackingEvent` 完整規則與測試。
  - E 的正式 InventoryPort 替換後重跑 handover。
- **工時**：`[F 補]`

#### 2026-10-31 ｜ 前端主流程與 bug fix

- **目標**：把後端 callable 接到 UI，完成可 Demo 的主流程。
- **完成內容**：
  - `feat/fulfillment-ui` 分支：13 個頁面、role routing、中英 i18n、錯誤處理。
  - Packer：`PickListPage`、`PackPage`（建立 package、加入品項、封箱、瀏覽器列印標籤）。
  - Coordinator：`CoordinatorOrdersPage`、`DispatchListPage`、`DispatchCreatePage`、`DispatchDetailPage`（建立、分配、交接）。
  - Manager：`ManagerOverviewPage`（Firestore count 統計）、`DataInspectorPage`（中英資料檢視）。
  - Tracking：`TrackingPage`（精確搜尋＋詳情 drawer＋timeline）。
  - 登入／權限：`LoginPage`、`AuthProvider`、`ProtectedRoute`、`ForbiddenPage`、`AppLayout`。
- **檔案／證據**：
  - commit `2e9868f`：13 files changed, 2,601 insertions（前端主流程）
  - commit `3f8d7b4`：package creation／dispatch submit guard 收緊
  - `web/src/features/*`（13 頁，約 3,180 行）
  - `web/src/i18n/`（中英翻譯）
- **決策／理由**：
  - 前端只讀 Firestore、所有寫入走 callable；rules 拒絕 client 寫入。
  - i18n 用自家 `LanguageProvider`，不引入大型套件；語言存 `localStorage`。
  - Manager 統計用 Firestore count，不另外建報表 DB。
- **問題與解法**：
  - 重複送出建立 package／派送單 → `3f8d7b4` 加上 submit guard（loading／disabled／狀態檢查）。
  - 打包頁的 `packagedQty` 可能超過 `pickedQty` → 後端 `addPackageItems` 防 over-pack，前端也顯示錯誤。
  - 建置 bundle 2.25 MB（gzip 651 KB）→ 目前可接受；後續可 dynamic import／manualChunks。
- **待辦**：
  - Google Maps（P1）未接。
  - 標籤 PDF 仍是瀏覽器列印版。
  - Playwright 瀏覽器 E2E 未建立。
- **工時**：`[F 補]`

#### 2026-11-04 ｜ 測試、建置與現況盤點

- **目標**：確認目前 main／feature 分支可跑，整理交付狀態。
- **完成內容與結果**：
  - `npm test`：2 個 test file、**23 tests passed**（1.17s）。
  - `npm run typecheck`：`@wms/shared`、`@wms/functions`、`@wms/web` **全部通過**。
  - `npm run build`：functions 175.14 KB；web 2,255.75 KB（gzip 651.01 KB），成功，但有 chunk > 500 KB 警告。
  - 依 `docs/07`：rules 7 tests、smoke 全流程（揀貨→打包→標籤→派送→交接→查詢）先前已通過；本次未重跑 emulator 測試。
- **檔案／證據**：
  - 本機終端輸出（2026-11-04）
  - `docs/07-f-implementation-status.md`
- **決策／理由**：
  - 先確保 typecheck／unit／build 綠，再處理 PDF／Maps／E2E。
- **問題與解法**：
  - web bundle 過大 → 先記錄 warning，不在 Phase 1 強制拆包。
  - emulator 測試需要 Java 21；若 CI 失敗，先檢查 Java 版本與殘留 Node 程序。
- **待辦**：
  - 提交前重跑 `npm run test:rules`、`npm run test:smoke`。
  - 補標籤 PDF、Google Maps、Playwright E2E。
  - 與 E 的正式 inventory 模組整合。
- **工時**：`[F 補]`

#### 2026-11-11 ｜ 標籤 PDF、地圖、E2E 與 bundle 拆分

- **目標**：補完 docs/07 §3.1 的 F 缺口，讓 11/15 提交前有可重現的驗證。
- **完成內容**：
  - **標籤 PDF**：新增 `label-pdf.ts`（PDFKit＋bwip-js Code128／QR），`generateLabel` 在 transaction 外產生並上傳 `labels/{packageNo}.pdf`，transaction 內只更新 metadata／狀態；回傳 `pdfPath`、`pdfPending:false`。Pack 頁新增「下載 PDF」。
  - **Google Maps**：新增 `TrackingMap.tsx`，以 `VITE_GOOGLE_MAPS_API_KEY` 動態載入 Maps JavaScript API；無 key 時顯示提示。`addTrackingEvent` schema／type／seed 加 `lat`／`lng`。
  - **追蹤規則**：新增 `tracking-state.ts`，驗證事件時間不可倒退／不可未來、DELIVERED 後不可再加事件、RETURNED 只能從 EXCEPTION；補 8 個 unit tests。
  - **Playwright E2E**：新增 `playwright.config.ts` 與 4 個測試（Packer 揀貨清單、Staff 庫存頁、Coordinator 訂單、Tracking＋地圖 fallback）；`npm run test:e2e` 用 `emulators:exec` 自動 seed。
  - **Bundle 拆分**：Vite `manualChunks` 拆成 firebase／antd／react／query／vendor；最大 chunk 從單一 2.25 MB 降為 antd 1.02 MB。
  - **Bug fix**：E2E 發現 Tracking 只填一個欄位時，空欄位導致 `VALIDATION_ERROR [400]`；前端過濾空值、後端 `optionalSearchText` 接受 `''`／`null`。
  - docs/01–04 加註「歷史文件／已被 docs/05 取代」。
- **檔案／證據**：
  - `functions/src/modules/fulfillment/label-pdf.ts`、`label-pdf.spec.ts`
  - `functions/src/modules/fulfillment/package.functions.ts`、`functions/src/shared/storage.ts`
  - `functions/src/core/tracking-state.ts`、`tracking-state.spec.ts`
  - `web/src/components/TrackingMap.tsx`、`web/src/features/tracking/TrackingPage.tsx`、`web/src/features/fulfillment/PackPage.tsx`
  - `tests/e2e/fulfillment.spec.ts`、`playwright.config.ts`
  - `web/vite.config.ts`、`packages/shared/src/schemas.ts`
- **決策／理由**：
  - PDF 產生與 Storage 上傳不可放在 Firestore transaction 內；改成「先產生上傳，再 transaction 驗證寫入」。
  - 地圖是加分項，沒有 API key 不能阻塞 Demo → 以環境變數開關，fallback 顯示提示。
  - E2E 用 `emulators:exec` 包住 seed 與 Vite webServer，CI 不需要真 Firebase。
- **問題與解法**：
  - bwip-js 的 `eclevel` 不在型別定義內 → 移除該選項，使用預設值。
  - Functions emulator 不會自動傳 `STORAGE_EMULATOR_HOST` → `shared/storage.ts` 在 emulator 下設 `localhost:9199`。
  - 空字串欄位被 zod 拒絕 → 前端清理＋後端 preprocess。
  - `bwip-js` 的 `node` export condition 讓 TS Bundler 找不到型別 → functions tsconfig 加 `customConditions: ["node"]`。
- **待辦**：
  - 標籤中文需 `LABEL_FONT_PATH` 指向 CJK 字型（預設 Helvetica 只有 Latin）。
  - 真實 Firebase 部署與 Maps key 由 G／組員提供。
  - 個人工時與 Demo 截圖待 F 本人補齊。
- **工時**：`[F 補]`

### 5.3 F 的測試與驗證

| 項目 | 指令 | 2026-11-11 結果 |
| --- | --- | --- |
| Unit tests | `npm test` | 5 files／39 tests passed |
| Typecheck | `npm run typecheck` | shared／functions／web 全部通過 |
| Build | `npm run build` | 成功；functions 209 KB；web 拆成 firebase 592 KB／antd 1,016 KB／react 264 KB／vendor 258 KB／index 100 KB |
| Rules tests | `npm run test:rules` | 10／10 passed |
| Smoke | `npm run test:smoke` | 全流程 passed（含 PDF 下載與 E 收貨→上架→盤點→審批→調整） |
| Browser E2E | `npm run test:e2e` | 4／4 passed（Chromium） |

### 5.4 F 的決策紀錄

| # | 決策 | 理由 | 影響 |
| --- | --- | --- | --- |
| F-1 | 改用 React + Firebase | 課程環境、免 Docker、快速 Demo | docs/01–04 部分失效；callable 取代 REST |
| F-2 | 所有寫入走 callable | 安全、可稽核、交易一致 | client 不能直接寫 Firestore |
| F-3 | 短揀需填原因 | 真實倉庫常見，避免整單卡死 | 前端表單與後端 validator 都要做 |
| F-4 | 一派遣單對一訂單 | 降低狀態機與交易複雜度 | 多訂單合併留 P1 |
| F-5 | 交接才扣庫存 | 貨物離倉才減少 on-hand | 依賴 E 的 InventoryPort |
| F-6 | 標籤先做瀏覽器列印 | PDF 產生尚未完成 | `generateLabel` 回 `pdfPending: true` |

### 5.5 F 的風險與待辦

- [x] 標籤 PDF 產生與 Storage 上傳（`pdfPath`、`pdfPending:false`）。
- [x] Google Maps 程式完成（需 `VITE_GOOGLE_MAPS_API_KEY`）。
- [x] Playwright 瀏覽器 E2E（4 tests）。
- [x] 與 E 的正式 inventory 模組整合（reservation＋bin balance）。
- [x] `addTrackingEvent` 完整時間／狀態／座標規則與 tests。
- [x] 前端 bundle 拆分（Vite manualChunks）。
- [x] docs/01–04 加註「歷史文件／已被 docs/05 取代」。
- [ ] 標籤中文需 CJK 字型（`LABEL_FONT_PATH`）。
- [ ] 真實 Firebase 部署與 Maps key（G／組員）。
- [ ] 個人工時與 Demo 截圖待本人補齊。

### 5.6 F 的證據清單

- commits：`5287b0b`（scaffold）、`2e9868f`（前端主流程）、`3f8d7b4`（bug fix）、2026-11-11 完成 PDF／Maps／E2E 的 commit（提交後補 hash）
- `functions/src/core/`（狀態機＋tracking-state＋validators＋specs）
- `functions/src/modules/fulfillment/label-pdf.ts`、`label-pdf.spec.ts`
- `functions/src/modules/dispatch/`、`modules/inventory/`
- `web/src/features/`（含 inventory）、`web/src/components/TrackingMap.tsx`
- `packages/shared/src/`
- `seed/seed.ts`
- `tests/integration/smoke.ts`、`tests/e2e/fulfillment.spec.ts`
- `tests/rules/firestore.rules.test.ts`
- `playwright.config.ts`
- `docs/04`、`docs/05`、`docs/07`、`docs/08`、`docs/09`、`docs/10`

---

## 6. G — GitHub、CI、整合與部署

### 6.1 範圍

- GitHub repo、分支策略、branch protection、collaborators、labels／milestones。
- CI（typecheck／test／build／emulator 整合測試）。
- Firebase 專案、Auth、Firestore、Storage、Hosting、Functions 部署。
- 跨模組契約測試與 E2E、release tag。

### 6.2 日誌

#### 2026-10-30 ｜ Repo 與協作規範

- **目標**：建立三人可協作、可審核的 GitHub 流程。
- **完成內容**：
  - GitHub Flow：`main` 保護、feature branch、PR、squash merge。
  - Conventional Commits、PR 模板、issue 模板（feature／bug）。
  - `CODEOWNERS` 預設由 G 審核，F／E 模組再細分。
  - `docs/02` 寫明分支命名、commit type／scope、PR checklist、labels／milestones。
- **檔案／證據**：
  - `.github/CODEOWNERS`
  - `.github/pull_request_template.md`
  - `.github/ISSUE_TEMPLATE/feature.yml`、`bug.yml`
  - `docs/02-repo-structure-and-git-workflow.md`
- **決策／理由**：
  - 三人團隊用 GitHub Flow 比 Git Flow 簡單；`main` 隨時可 Demo。
  - PR 需 1 approval＋CI，避免直接 push `main`。
- **問題與解法**：
  - GitHub Free 的 private repo 若部分保護功能不可用 → 用團隊規範＋PR 模板補上，並在 Logbook 記錄（docs/02 已註明）。
  - `CODEOWNERS` 目前還是 `@chenheungkuen-beep` → 提交前要換成真實組員帳號。
- **待辦**：
  - 在 GitHub Settings 實際開啟 branch protection、required status checks、squash merge。
  - 把 E、F 加為 collaborator。
  - 補 labels／milestones 截圖。
- **工時**：`[G 補]`

#### 2026-10-30 ｜ CI workflow

- **目標**：每次 PR／push main 都自動跑型別、測試、建置與 emulator 整合測試。
- **完成內容**：
  - `.github/workflows/ci.yml`：
    - checkout、Node 20、Java 21（Temurin）。
    - `npm ci` → `npm run typecheck` → `npm test` → `npm run build`。
    - `firebase emulators:exec --project demo-wms --only auth,firestore,functions,storage "npm run test:rules && npm run seed && npm run test:smoke"`。
- **檔案／證據**：
  - `.github/workflows/ci.yml`
  - `docs/06-g-setup-checklist.md`
- **決策／理由**：
  - 用 emulator 跑整合測試，CI 不需要 Blaze 或真實 Firebase 專案。
  - Java 21 是 firebase-tools 15＋Firestore emulator 的要求；Java 17 會失敗。
- **問題與解法**：
  - Windows 本機曾遇 `socket hang up`／heap OOM → 原因是殘留的 smoke／emulator Node 程序；解法是關掉舊程序再跑（docs/06 FAQ）。
  - Port 被佔用 → 關閉舊 dev server／emulator。
- **待辦**：
  - 補 CI 綠燈的 run 連結與截圖。
  - 確認 branch protection 的 required check 是 `ci / test`。
- **工時**：`[G 補]`

#### 2026-10-30 ｜ Firebase 設定與 deploy workflow

- **目標**：把本機 scaffold 變成可部署的 Firebase 專案。
- **完成內容**：
  - `firebase.json`：Firestore rules／indexes、Storage rules、Functions（source `functions`、runtime `nodejs20`）、Hosting（`web/dist`、SPA rewrite）、emulator ports。
  - `.firebaserc`：`demo-wms`（emulator）、`wms-dev`、`wms-prod` aliases。
  - `.github/workflows/deploy.yml`：`workflow_dispatch` 選 dev／prod → build → `google-github-actions/auth`（`FIREBASE_SERVICE_ACCOUNT`）→ `firebase deploy`。
  - `firestore.rules`、`firestore.indexes.json`、`storage.rules`。
- **檔案／證據**：
  - `firebase.json`、`.firebaserc`
  - `.github/workflows/deploy.yml`
  - `firestore.rules`、`firestore.indexes.json`、`storage.rules`
  - `docs/06` §2–§3
- **決策／理由**：
  - deploy 用 `workflow_dispatch` 手動觸發，避免 push 自動上 prod。
  - dev／prod 用 GitHub Environments 分開 secret。
- **問題與解法**：
  - Functions／Storage 部署需要 Blaze → 要先升級並設 budget alert。
  - `.firebaserc` 的 `wms-dev`／`wms-prod` 目前是 alias，還不是真實 project ID → 部署前要改。
- **待辦**：
  - 建 `wms-dev`／`wms-prod`、升級 Blaze、設 budget alert。
  - 開 Google Auth、OAuth consent、test users、authorized domains。
  - 建 Storage bucket、Hosting site。
  - 產生 service account 並放 GitHub secret `FIREBASE_SERVICE_ACCOUNT`。
  - 第一次 `firebase deploy --only firestore:rules,firestore:indexes,storage`。
  - Google Maps API key（P1）。
- **工時**：`[G 補]`

#### 2026-10-31 ｜ 整合測試鏈（rules／seed／smoke）

- **目標**：提供一鍵驗證的整合測試，讓 F 的流程與 E 的 inventory 契約可以被檢查。
- **完成內容**：
  - `tests/rules/firestore.rules.test.ts`：7 個 rules 測試（Packer 只能讀自己的 pick list、不能讀 costs、client 寫入被拒等）。
  - `tests/integration/smoke.ts`：揀貨→打包→標籤→派送→分配→交接→查詢。
  - `seed/seed.ts`：5 張訂單、5 個 package、2 張派送單、4 個測試帳號、SKU 庫存。
  - CI 用 `emulators:exec` 串起 rules → seed → smoke。
- **檔案／證據**：
  - `tests/rules/firestore.rules.test.ts`
  - `tests/integration/smoke.ts`
  - `seed/seed.ts`
  - `docs/07` §1（Full CI sequence）
- **決策／理由**：
  - MVP 先用 API-level smoke，不建瀏覽器 E2E；Playwright 留 Phase 3。
  - rules 測試直接驗證「client 不能寫」與 role 邊界。
- **問題與解法**：
  - Emulator 啟動需要 Java 21、Auth／Firestore／Functions／Storage 四個服務 → CI 固定 `--only auth,firestore,functions,storage`。
  - Emulator 重啟後資料消失 → 每次先 `npm run seed`。
- **待辦**：
  - E 的正式 InventoryPort 完成後，補契約測試（不足庫存 rollback、重複 handover）。
  - Playwright E2E 未建立。
- **工時**：`[G 補]`

#### 2026-11-04 ｜ 現況盤點

- **完成內容**：
  - 對照 `docs/07` §3.3，確認 G 的未完成項。
  - 確認 repo 內 CI／deploy／Firebase 設定檔已存在，但尚未連到真實 Firebase 專案。
- **目前缺口**：
  - `wms-dev`／`wms-prod` 真實 project ID、Blaze、budget alert。
  - Google OAuth consent／test users／authorized domains。
  - Service account 與 GitHub secret。
  - 第一次 rules／indexes／storage／functions／hosting 部署。
  - Branch protection、collaborators、CODEOWNERS 真實帳號。
- **下一步**：
  - 先完成 dev 專案與 deploy，取得 Hosting URL。
  - 把 CI 綠燈與 deploy 截圖補進本文件。
- **工時**：`[G 補]`

#### 2026-11-11 ｜ CI 加入 E2E、規則／索引同步、部署文件更新

- **目標**：讓 CI 除了 typecheck／unit／build／rules／smoke，也能跑瀏覽器 E2E；把新增的 E collections 納入規則與索引。
- **完成內容**：
  - `.github/workflows/ci.yml` 新增 `e2e` job：Node 20＋Java 21＋`npm ci`＋`npm run build`＋`npx playwright install --with-deps chromium`＋`npm run test:e2e`。
  - `package.json` 新增 `test:e2e`（`firebase emulators:exec` 包住 seed＋Playwright）與 `playwright:install`。
  - 新增 `playwright.config.ts`、`tests/e2e/fulfillment.spec.ts`（4 tests）。
  - `firestore.rules` 補 inventory／locations／movements／receipts／counts／adjustments／reservations 的讀取權限；`firestore.indexes.json` 補庫位、movement、盤點、收貨索引。
  - `docs/06` 更新狀態、E2E 指令、部署注意事項與驗收清單。
- **檔案／證據**：
  - `.github/workflows/ci.yml`、`package.json`、`playwright.config.ts`、`tests/e2e/`
  - `firestore.rules`、`firestore.indexes.json`
  - `docs/06-g-setup-checklist.md`
  - 本機 `npm run test:e2e` 4／4 passed
- **決策／理由**：
  - E2E 放 CI 的獨立 job，避免拖慢原本的 unit／rules job。
  - 用 `emulators:exec` 自動起 emulator，不需要 GitHub secret 或真 Firebase。
- **問題與解法**：
  - E2E 第一次跑發現 Tracking 空欄位 400 → 已修前後端（見 F 2026-11-11）。
  - CI 的 ubuntu-latest 需 Java 21；已沿用 `setup-java`。
- **待辦**（需要 G 本人操作）：
  - 建 `wms-dev`／`wms-prod`、Blaze、budget alert。
  - `.firebaserc` 真實 project ID、`FIREBASE_SERVICE_ACCOUNT` secret。
  - 第一次 deploy、Hosting URL、branch protection、collaborators、CODEOWNERS 真實帳號。
  - 補 CI 綠燈／deploy 截圖。
- **工時**：`[G 補]`

#### 2026-11-11 ｜ 建立真實 Firebase 專案、部署 Firestore rules 與 Hosting

- **目標**：把系統從 emulator 切換到真實 Firebase，先完成不需要 Blaze 的部分。
- **完成內容**：
  - 用 Firebase CLI 建立專案 `wms-phase1-prod`（顯示名稱 WMS Prod）與 Web App `WMS Web`。
  - 建立 `asia-east1` Firestore Native database；部署 `firestore.rules` 與 `firestore.indexes.json`。
  - 部署 Hosting：<https://wms-phase1-prod.web.app>（HTTP 200）。
  - `.firebaserc` 的 `default`／`dev`／`prod` 指向 `wms-phase1-prod`；`emulator` 保留 `demo-wms`。
  - `web/.env` 寫入真實 SDK config；新增 `VITE_USE_EMULATOR` 開關（`true` 連 emulator、`false` 連真 Firebase）。
  - `LoginPage` 的 Email 表單改由 `VITE_ENABLE_EMAIL_LOGIN` 控制，正式 build 也能顯示。
  - 新增 `npm run seed:real`（`ALLOW_REAL_SEED=true`）。
  - 修正 Windows 上 Functions predeploy：`npm --prefix functions run build`。
- **檔案／證據**：
  - `.firebaserc`、`firebase.json`、`package.json`、`web/.env.example`
  - `web/src/lib/firebase.ts`、`web/src/features/auth/LoginPage.tsx`
  - 專案 Console：<https://console.firebase.google.com/project/wms-phase1-prod/overview>
  - Hosting：<https://wms-phase1-prod.web.app>
- **決策／理由**：
  - 只用一個真實專案（prod）先降低維運複雜度；之後要 dev／prod 分離再加。
  - 用環境變數切換 emulator／real，避免改程式碼。
- **問題與解法**：
  - Firestore API 初次啟用有 propagation delay → 以背景重試建立 database。
  - Storage 無法用 CLI 初始化 → 需 Console Get Started + Blaze。
  - Functions 部署被 Blaze 擋下 → 先完成 rules／Hosting，Functions 待升級後再部署。
  - Windows predeploy 的 workspace 路徑出錯 → 改用 `npm --prefix functions`。
- **待辦**（需 G 本人於 Console 操作）：
  - Authentication → 啟用 Google／Email-Password，設定 authorized domains。
  - 升級 Blaze、設定 budget alert。
  - Storage Get Started、部署 `functions,storage`。
  - 產生 service account → GitHub secret；執行 `seed:real`。
- **工時**：`[G 補]`

#### 2026-11-11 ｜ Blaze 升級後部署 Functions／Storage（Node.js 22）

- **目標**：在 Blaze 啟用後把 17 支 callable 與 Storage rules 部署到 `wms-phase1-prod`。
- **完成內容**：
  - 確認 Blaze 已生效；Functions 部署首次因 **Node.js 20 已於 2026-10-30 退役** 失敗。
  - 將 `firebase.json` runtime、`functions/package.json` engines／tsup target、`.nvmrc`、CI／deploy workflow 全部升級到 **Node.js 22**。
  - 部署 17 支 Functions（`asia-east1`、`nodejs22`）：auth／pick list／package／label／dispatch／tracking／inventory。
  - 設定 Artifact Registry cleanup policy（保留 7 天）。
  - Storage bucket 建立後，`storage.rules` 部署成功。
  - 修正 `seed:real` 會強制設定 emulator host 的 bug；現在 `ALLOW_REAL_SEED=true` 會正確連真實 Firestore。
- **檔案／證據**：
  - `firebase.json`、`functions/package.json`、`.nvmrc`、`.github/workflows/*.yml`、`seed/seed.ts`
  - `firebase functions:list`：17 支 callable、v2、nodejs22、asia-east1
  - Storage rules：`released rules storage.rules to firebase.storage`
- **問題與解法**：
  - Node 20 退役 → 升級 Node 22；部署成功。
  - Functions 部署雖成功，但因 cleanup policy 警告回傳 exit 1 → 以 `functions:artifacts:setpolicy` 補上。
  - `seed:real` 仍設定 `FIRESTORE_EMULATOR_HOST` → 改為只有非 real 模式才設定。
- **待辦**：
  - Authentication → Email/Password 仍為 `PASSWORD_LOGIN_DISABLED`，需 Console 啟用。
  - `npm run seed:real` 需要 service account JSON／ADC。
- **工時**：`[G 補]`

#### 2026-11-11 ｜ 真實資料 seed 與部署驗證

- **目標**：用 service account 寫入真實 Auth／Firestore，並在真實 Hosting 驗證登入與 callable。
- **完成內容**：
  - 使用 `GOOGLE_APPLICATION_CREDENTIALS` 執行 `npm run seed:real`：4 個測試帳號、5 張訂單、5 個 package、2 張派送單、庫存／庫位／reservation。
  - Email/Password provider 啟用後，`packer@wms.local` 在 <https://wms-phase1-prod.web.app> 成功登入並看到 `PL-20261030-0001`。
  - `searchDispatches` callable 查到 `TRK-0002`，時間軸顯示 Taipei Hub。
  - 修正 `storageBucket()` 對新專案 bucket 名稱的解析（`.firebasestorage.app`）。
  - 真實 PDF 驗證：`generateLabel` 產生 4,367 bytes PDF，從 Storage 下載回傳 `%PDF-`。
- **證據**：
  - `seed:real` 輸出（Seed complete）
  - 真實 Hosting Playwright 登入截圖
  - `firebase functions:list`（17 支、nodejs22）
- **待辦**：
  - 設定 GitHub secret `FIREBASE_SERVICE_ACCOUNT`、branch protection、CI／deploy 截圖。
  - 真實 PDF 標籤下載驗證（Storage bucket 修正後）。
- **工時**：`[G 補]`

### 6.3 G 的決策紀錄

| # | 決策 | 理由 | 影響 |
| --- | --- | --- | --- |
| G-1 | GitHub Flow＋PR＋1 approval | 三人團隊簡單、main 可 Demo | 需要 branch protection |
| G-2 | CI 用 Firebase Emulator | 不需要 Blaze／真專案 | CI 需 Java 21、啟動較慢 |
| G-3 | deploy 手動 workflow_dispatch | 避免誤上 prod | 部署需人工觸發 |
| G-4 | dev／prod 分 Environment | secret 隔離 | 要設兩組 service account |
| G-5 | MVP 用 API smoke，不用 Playwright | 時間有限、先保主流程 | 瀏覽器 E2E 留 Phase 3 |

### 6.4 G 的風險與待辦

- [x] CI 加入 Playwright e2e job 與正式 `test:e2e` 腳本。
- [x] rules／indexes 補 E collections。
- [x] docs/06 更新 E2E 與部署注意事項。
- [x] 與 E 的 InventoryPort 契約測試（rules＋smoke 已在 CI 內）。
- [x] 建立真實 Firebase 專案 `wms-phase1-prod`、Web App、Firestore database。
- [x] `.firebaserc` 真實 project ID。
- [x] 部署 Firestore rules／indexes。
- [x] 第一次 Hosting 部署：<https://wms-phase1-prod.web.app>
- [ ] 升級 Blaze、設定 budget alert（需 G 本人）。
- [ ] OAuth consent／test users／authorized domains（需 G 本人）。
- [ ] Storage Get Started 與 `functions,storage` 部署（需 Blaze）。
- [ ] `FIREBASE_SERVICE_ACCOUNT` secret（需 G 本人）。
- [x] `seed:real` 寫入真實 Firestore（service account JSON／ADC）。
- [ ] Branch protection／collaborators／CODEOWNERS（需 G 本人）。
- [ ] CI 綠燈與 deploy 截圖（需 G 本人）。

### 6.5 G 的證據清單

- `.github/workflows/ci.yml`
- `.github/workflows/deploy.yml`
- `.github/pull_request_template.md`
- `.github/ISSUE_TEMPLATE/feature.yml`、`bug.yml`
- `.github/CODEOWNERS`
- `firebase.json`、`.firebaserc`
- `firestore.rules`、`firestore.indexes.json`、`storage.rules`
- `tests/rules/firestore.rules.test.ts`
- `tests/integration/smoke.ts`
- `tests/e2e/fulfillment.spec.ts`
- `playwright.config.ts`
- `docs/06-g-setup-checklist.md`

---

## 7. 共同紀錄

### 7.1 2026-10-30 ｜ 技術棧切換（E／F／G）

- **決策**：從 NestJS＋PostgreSQL 改為 React＋Firebase。
- **參與**：F 提出 Firebase 藍圖；E 確認庫存契約可在 Firestore transaction 內完成；G 確認 CI／部署與 Blaze 成本。
- **影響**：docs/01–04 部分失效；docs/05 成為 F 的實作依據；E 的 inventory 改用 `InventoryPort`；G 的 CI 改用 emulator。
- **風險**：callable 與 SRS 的 REST 要求有落差；Firestore 無 JOIN；vendor lock-in。

### 7.2 2026-10-31 ｜ 主流程整合（F／G）

- **結果**：`npm run test:smoke` 跑通揀貨→打包→標籤→派送→分配→交接→查詢；rules 7 tests 通過。
- **證據**：`docs/07` §1、`tests/integration/smoke.ts`。
- **備註**：這是 API-level 驗證，不是瀏覽器 E2E；前端另外以手動 Demo 驗證。

### 7.3 2026-11-04 ｜ Logbook 與狀態盤點（E／F／G）

- **結果**：整理本文件；重跑 `npm test`（23 passed）、`npm run typecheck`（三 workspace 通過）、`npm run build`（成功）。
- **待辦**：E／G 補個人日期與工時；補 CI／deploy 截圖；重跑 emulator 測試。

### 7.4 每週五整合（持續）

- 依 docs/02：關閉 stale PR、更新 README／Logbook、確認 `main` 可跑。
- 每次整合記錄：CI 狀態、已知 bug、下週目標。

### 7.5 2026-11-11 ｜ 完成 F／E／G 缺口與全鏈驗證

- **結果**：
  - F：標籤 PDF（Storage＋下載）、Google Maps（環境變數開關）、追蹤事件規則、Playwright E2E、bundle 拆分。
  - E：正式 inventory 模組、reservations、入庫／上架／盤點審批／調整 API 與 UI。
  - G：CI e2e job、rules／indexes 同步、docs/06 更新。
- **驗證**：`typecheck` 通過；`npm test` 39 tests；`build` 成功；rules 10 tests；smoke 全流程；E2E 4 tests。
- **證據**：`docs/07` §2、本文件 §8、`tests/e2e/`、`tests/integration/smoke.ts`。
- **備註**：真實 Firebase 部署、OAuth、branch protection、個人簽名與工時仍需組員本人完成；本文件不代填。

### 7.6 與 SRS 的對照

| SRS 需求 | 本專案實作 | 狀態／說明 |
| --- | --- | --- |
| 1.2 四種使用者角色 | `roles.ts`＋role routing＋rules | ✅ |
| 2.4 輸入驗證 | zod schemas＋validators | ✅ |
| 2.5 多條件搜尋 | Tracking 精確搜尋（dispatchNo／orderNo／trackingNo）；庫存篩選用精確 SKU | 🟡 |
| 2.3.1 RESTful API 與 ERP 交換 | Cloud Functions callable | ⚠️ 偏離；必要時加 REST wrapper |
| 2.3.3 Offline PDA | 不支援 | ❌ out of scope |
| 3.1 入庫／上架／盤點／調整 | E 已實作 callable 與 UI（含審批） | ✅ |
| 3.2 報表模板／警報 | 未做 | ❌ Phase 2 |
| 4 HazMat／冷鏈 | 不支援 | ❌ out of scope |
| 5.1 RBAC | custom claim＋rules | ✅ |

### 7.7 2026-11-12 ｜ P1：主檔、reservation 生命週期、例外流程

- **目標**：補齊 master data、reservation 建立／釋放／對帳，以及取消／作廢／退貨等補償流程。
- **完成內容**：
  - 新增 `skus`／`locations` 主檔與 `upsertSku`／`upsertLocation`、Manager 主檔頁；入庫／上架／盤點／調整改驗主檔。
  - 新增 `reserveOrder`／`releaseReservation`／`reconcileInventory`；交接短揀時釋放完整 reservation，修正 `reserved` 殘留。
  - 新增 `cancelPickList`／`cancelDispatch`／`voidPackage`／`createReturn`，含 package lock、訂單狀態補償、標籤刪除與退貨回補。
  - `approveCycleCount`／`adjustStock` 阻擋 `available < 0`。
  - 新增 InventoryPage 保留／對帳頁籤、MasterDataPage、Data Inspector 新頁籤、Pack／Dispatch 例外操作。
  - Seed 擴充為 6 訂單、2 揀貨單、3 SKU、7 庫位；smoke／rules／E2E 擴充。
- **驗證**：
  - `npm run typecheck` 通過。
  - `npm test`：5 files／46 tests。
  - `npm run build` 成功。
  - `npm run test:rules`：14／14。
  - `npm run test:smoke`：主流程＋主檔＋reserve／release＋cancel／void／return 全綠；短揀後 SKU-002 `reserved=9`。
  - `npm run test:e2e`：5／5。
- **待辦**：
  - 正式環境重新部署 26 支 Functions、rules／indexes，重跑 `seed:real`。
  - 部分退貨、退貨檢驗、已交接取消派送單列為後續。

### 7.8 2026-11-12 ｜ Manager 標籤檢視＋派送列表篩選

- **完成內容**：
  - 新增 `/manager/labels`：列出 labels、package／訂單／barcode 搜尋、重印次數、列印時間、派送單、PDF 下載；Storage rules 已允許 Manager 讀取。
  - Seed 的 LABELED package 改用 `renderLabelPdf` 產生實際 PDF 並上傳 Storage emulator，Manager 可直接開啟。
  - 派送列表改為 Firestore cursor 分頁（20 筆／頁），新增狀態、車隊、建立日期區間篩選與清除。
  - `firestore.indexes.json` 新增 `fleetId + createdAt` 與 `status + fleetId + createdAt` 複合索引。
  - E2E 擴充 Coordinator 派送列表篩選與 Manager 標籤頁驗證。
- **驗證**：`npm run typecheck`、`npm test`（46）、`npm run build`、`npm run test:rules`（14）、`npm run test:smoke`、`npm run test:e2e`（5）全綠。

### 7.9 2026-11-12 ｜ 揀貨草稿、部分退貨、標籤 PDF 補欄位

- **完成內容**：
  - 新增 `savePickListDraft` 與 `pickLists/{pickListNo}/drafts/{uid}`；Packer 可儲存／恢復草稿，完成或取消時刪除；rules 限制只能讀自己的草稿。
  - `createReturn` 改為部分退貨：`returns/{returnNo}`、累計已退量、不得超退；全部退完才把派送單／訂單轉 `RETURNED`。DispatchDetailPage 新增逐 SKU 退貨數量與退貨歷史。
  - 標籤 PDF 新增 `dispatchNo`、去識別化目的地；`generateLabel` 讀 active dispatch／order destination，seed 的派送標籤也帶 dispatchNo。
  - Seed 的 LABELED package 會產生實際 PDF；`orders` 增加 `destination`。
- **驗證**：
  - `npm run typecheck` 通過。
  - `npm test`：5 files／47 tests。
  - `npm run build` 成功。
  - `npm run test:rules`：16／16。
  - `npm run test:smoke`：含 draft save/delete、partial＋full return、reconcile 全綠。
  - `npm run test:e2e`：5／5。
- **待辦**：
  - 正式環境重新部署 27 支 Functions／rules／indexes；`seed:real` 已完成。

---

## 8. 測試與驗證總表

| 測試 | 指令 | 結果（2026-11-12） | 備註 |
| --- | --- | --- | --- |
| Unit tests | `npm test` | 5 files／47 tests passed | state machine 11＋validators 15＋tracking 8＋inventory／master schemas 11＋label PDF 2 |
| Typecheck | `npm run typecheck` | shared／functions／web 全部通過 |  |
| Build | `npm run build` | 成功；functions 264.17 KB；web 已拆 chunk | firebase 594／antd 1,029／react 264／vendor 259／index 141 KB |
| Rules tests | `npm run test:rules` | 16／16 passed | 含 Staff 配送／主檔權限、Packer 草稿、client 寫入拒絕、退貨讀取 |
| Smoke | `npm run test:smoke` | 全流程 passed | 含 PDF、master data、reserve／release、cancel／void／return、E 收貨→上架→盤點→核准→調整 |
| Browser E2E | `npm run test:e2e` | 5／5 passed | Chromium；Packer／Staff／Coordinator 篩選／Manager 主檔／保留／標籤／Tracking |

---

## 9. 已知限制與風險

| 項目 | 狀態 | 影響 | 處理 |
| --- | --- | --- | --- |
| 標籤 PDF／Storage 上傳 | ✅ | 已產生 A6 PDF 並上傳；前端可下載 | 中文需設 `LABEL_FONT_PATH`（CJK 字型） |
| Google Maps | ✅ 程式完成 | 需 `VITE_GOOGLE_MAPS_API_KEY` | 未設 key 時顯示提示，時間軸仍可用 |
| Playwright E2E | ✅ | 5 個瀏覽器測試；CI 有 e2e job | 需 `npm run playwright:install` |
| E 的正式 inventory | ✅ | `FirestoreInventoryPort` 已含 reservations／locations／movements／短揀釋放 | 維持 `planConsume`／`applyConsume` 契約 |
| `assertReservation`＋對帳 | ✅ | 交接前驗證 ACTIVE reservation；`reconcileInventory` 可修正 reserved／available | 庫位／onHand 差異只報告 |
| Master data | ✅ | `skus`／`locations`＋Manager UI；入庫前需先建檔 | 舊資料需重跑 seed |
| 例外流程 | ✅ | 取消揀貨／取消派送／作廢 package／部分／全單退貨 | 退貨檢驗／報廢尚未支援 |
| 揀貨草稿 | ✅ | 儲存／恢復；完成或取消時清除 | rules 限定本人 |
| 標籤 PDF 欄位 | ✅ | dispatchNo／去識別化目的地 | 中文仍需 CJK 字型 |
| 真實 Firebase 部署 | ✅ | 27 支 Functions／rules／indexes 已部署；`seed:real` 已完成 | 後續只需 GitHub secret／branch protection |
| Emulator Google 登入 | ❌ | 只能用 email／password | dev／prod 用真 Google |
| Offline PDA | ❌ out of scope | SRS 2.3.3 未滿足 | 文件標示 Phase 2 |
| App Check／rate limit／backup | ❌ | 生產安全不足 | Phase 4 |
| Git 作者只有一人 | ⚠️ | 個人貢獻難以從 git 證明 | G 補 branch／commit／PR |

---

## 10. 提交前檢查清單

- [ ] E 補齊所有 `[E 補]`：實際日期、工時、遭遇的問題、截圖／PR。
- [ ] G 補齊所有 `[G 補]`：CI run 連結、branch protection 截圖、deploy 結果。
- [ ] F 補齊 `[F 補]` 的工時與 Demo 截圖。
- [ ] 每人至少有一個可指認的 commit／PR；若沒有，於 Logbook 誠實註明分工方式（pair／review／接手）。
- [x] README 已改為現行 Firebase 版本，移除 `{{ORG}}`／`{{REPO}}`／`{{TEAM}}` 模板佔位。
- [ ] `CODEOWNERS` 加上 E／G 真實 GitHub 帳號（目前只有 repo 擁有者 `@chenheungkuen-beep`）。
- [x] 更新 `.firebaserc` 真實 project ID（`wms-phase1-prod`）。
- [x] Hosting 已部署：<https://wms-phase1-prod.web.app>。
- [x] P1 27 支 Functions／rules／indexes 已部署。
- [x] `seed:real` 已用 service account 完成（2026-11-12）。
- [x] 重跑 `npm test`（47）、`npm run typecheck`、`npm run build`、`npm run test:rules`（16）、`npm run test:smoke`、`npm run test:e2e`（5），結果已貼於 §8。
- [ ] 補截圖：登入、揀貨、打包、PDF 標籤下載、建立派送、分配、交接、追蹤＋地圖、庫存作業、盤點審批、Manager 總覽、Data Inspector。
- [x] 更新 `docs/07` 的狀態與 TODO。
- [x] 確認沒有把未完成功能寫成已完成（外部部署與個人簽名仍標示待辦）。
- [ ] 匯出 PDF／放到課程指定位置。

---

## 11. 個人貢獻宣告

| 成員 | 負責模組 | 簽名 | 日期 |
| --- | --- | --- | --- |
| E | 登入、使用者與權限、庫存 |  |  |
| F | 訂單、揀貨、打包、派送、配送查詢 |  |  |
| G | GitHub、CI、整合、部署 |  |  |

> 以上內容經本人確認，日期與工時屬實；未完成項目已列於待辦與限制。
