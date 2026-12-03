# 09 — Database 使用指南（Cloud Firestore）

> **2026-12-03 分工對照（9 人）**：A = Liu Ya Tao（Team Leader + F.2）、B = Yim Pak Him（需求）、C = Liu Yizhen（架構）、D = LO Hong Chun（資料）、E = Chang Ruining（登入／庫存）、F = Chen Heung Keun（F.1 後端／訂單／追蹤）、G = Lai Ching Lam（GitHub／CI／部署）、H = Liu Yueyuan（測試用例）、I = Chan Yat Fung（Bug／回歸）。本文件原有的 E／F／G 是舊模組標籤；完整分配與邊界見 [`14-contribution-plan.md`](./14-contribution-plan.md)。

> 對象：F／E／G、接手開發者。  
> 版本：2026-11-11  
> 本專案已從 PostgreSQL 改為 **Cloud Firestore（NoSQL）**；舊的 `infra/compose` PostgreSQL 不再使用。

---

## 0. 先講清楚：這不是 SQL

| 項目 | 本專案 |
| --- | --- |
| 資料庫 | Cloud Firestore（Native mode） |
| 本機 | Firebase Emulator Suite，假 project `demo-wms` |
| 連線方式 | Firebase SDK（Web／Admin）＋ Security Rules；**沒有** host／port／username／password 連線字串 |
| 查詢 | Collection + Document；沒有 JOIN、沒有 SQL |
| 寫入 | App 內一律走 Cloud Functions callable；client 直接寫入會被 rules 拒絕 |

> 你不需要安裝 PostgreSQL、Docker 或 Adminer。  
> 要看資料，用 **Emulator UI** 或我們的 **Data Inspector**。

---

## 1. 兩種環境

| 環境 | Project ID | 用途 | 資料持久性 |
| --- | --- | --- | --- |
| 本機 Emulator | `demo-wms` | 開發、Demo、測試 | 預設重啟後可能消失；用 `npm run seed` 重建 |
| 真 Firebase | `wms-phase1-prod` | Demo／最終提交 | 永久；已建立，Firestore rules／indexes 已部署 |

本機不需要 Firebase 帳號；真環境需要 G 的 Firebase Console 設定（見 `docs/06`）。

---

## 2. 本機查看資料

### 2.1 Emulator UI（官方，英文）

<http://localhost:4000/firestore>

- 左側選 collection，例如 `orders`、`pickLists`、`packages`、`dispatchOrders`
- 點 document 可看欄位
- 可手動新增／修改／刪除 document（**只建議 debug 用**）
- Authentication 頁可看測試帳號
- Functions 頁可看 callable log
- Storage 頁可看標籤 PDF 路徑

### 2.2 App Data Inspector（我們的中英介面）

1. 用 `manager@wms.local` / `Dev@12345` 登入 <http://localhost:5173/>
2. 左側 **資料檢視 / Data Inspector**
3. 或直接開 <http://localhost:5173/admin/data>

可看：

- Orders／Pick Lists／Packages／Dispatch Orders／Tracking Events
- Carriers／Fleets／Handovers／Audit Logs
- 展開列可看子集合與原始 JSON
- 最多 100 筆；只讀

> Data Inspector 只有 Manager 能看，因為 Firestore rules 只讓 Manager 讀全部 collections。

---

## 3. Collections 與欄位

### 3.1 主要 collections

```text
users/{uid}
allowedUsers/{email}

orders/{orderNo}
  items/{skuId}
orderCosts/{orderNo}

pickLists/{pickListNo}
  items/{skuId}_{locationCode}

packages/{packageNo}
  items/{skuId}
labels/{packageNo}

carriers/{carrierId}
fleets/{fleetId}

dispatchOrders/{dispatchNo}
  packages/{packageNo}
  trackingEvents/{eventId}
cargoHandovers/{dispatchNo}
activeDispatchByOrder/{orderNo}
packageDispatchLocks/{packageNo}

idempotencyKeys/{key}
uniqueKeys/{key}
counters/{name}
auditLogs/{autoId}

skus/{skuId}                          # 主檔：name / barcode / uom / reorderPoint / active
locations/{locationCode}              # 主檔：zone / aisle / capacity / active

inventory/{skuId}                     # E：onHand / reserved / available
inventoryLocations/{skuId}__{loc}     # E：實體庫位數量
reservations/{orderNo}                # E：ACTIVE → CONSUMED／RELEASED
inboundReceipts/{receiptNo}           # E：收貨單
cycleCounts/{countId}                 # E：盤點單
stockAdjustments/{adjustmentId}       # E：庫存調整（冪等）
stockMovements/{autoId}               # E：INBOUND / PUT_AWAY / RESERVATION /
                                      #    RESERVATION_RELEASE / DISPATCH / RETURN / ADJUSTMENT
returns/{returnNo}                    # 部分／全單退貨（每筆一個 returnNo）
```

### 3.2 常用欄位

| Collection | 重要欄位 |
| --- | --- |
| `orders` | `status`、`customerName`、`hasShortage`、`version`、`createdAt`、`updatedAt` |
| `orders/items` | `skuId`、`requiredQty`、`pickedQty`、`packagedQty`、`packedQty` |
| `pickLists` | `orderNo`、`assigneeId`、`status`、`version` |
| `pickLists/items` | `orderItemId`、`locationCode`、`requiredQty`、`pickedQty`、`shortQty`、`shortageReason` |
| `packages` | `orderNo`、`status`、`note`、`version`、`sealedAt` |
| `labels` | `barcode`（= packageNo）、`format`、`pdfPath`、`pdfSize`、`pdfPending`、`reprintCount` |
| `dispatchOrders` | `orderNo`、`status`、`carrierId`、`fleetId`、`pickupAt`、`trackingNo`、`version` |
| `cargoHandovers` | `receiverName`、`handoverAt`、`hasDiscrepancy`、`discrepancyNote` |
| `trackingEvents` | `status`、`location`、`lat`、`lng`、`occurredAt`、`source`、`externalEventId` |
| `skus` | `skuId`、`name`、`barcode`、`uom`、`reorderPoint`、`active`、`version` |
| `locations` | `locationCode`、`zone`、`aisle`、`capacity`、`active`、`version` |
| `inventory` | `onHand`、`reserved`、`available` |
| `inventoryLocations` | `skuId`、`locationCode`、`qty` |
| `reservations` | `orderNo`、`status`（ACTIVE／CONSUMED／RELEASED）、`items[{ skuId, qty }]` |
| `inboundReceipts` | `receiptNo`、`skuId`、`qty`、`putAwayQty`、`locationCode`、`status`、`receivedBy` |
| `cycleCounts` | `countId`、`skuId`、`locationCode`、`systemQty`、`countedQty`、`difference`、`status`、`version` |
| `stockAdjustments` | `adjustmentId`、`skuId`、`qtyDelta`、`reason`、`locationCode`、`beforeOnHand`、`afterOnHand` |
| `stockMovements` | `skuId`、`type`、`qty`、`reason`、`refType`、`refId`、`before`、`after` |
| `returns` | `returnNo`（doc ID）、`dispatchNo`、`orderNo`、`locationCode`、`items`、`reason`、`fullyReturned`、`returnedBy`、`returnedAt`、`requestHash` |
| `pickLists/drafts` | `pickLists/{pickListNo}/drafts/{uid}`：`items[{ itemId, pickedQty, shortageReason, shortageNote }]` |
| `auditLogs` | `action`、`entityType`、`entityId`、`actorRole`、`createdAt` |

> 完整 schema 與交易設計見 `docs/05-f-firebase-blueprint.md` §3–§5。

---

## 4. 讀取資料（React）

前端只讀；寫入一律走 callable。

```ts
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';

const snap = await getDocs(
  query(collection(db, 'pickLists'), where('assigneeId', '==', userId)),
);

const rows = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
```

### 查詢必須符合 rules

例如 Packer 只能讀自己的 pick list：

```ts
where('assigneeId', '==', userId)   // 必須有這個 filter
```

如果 query 沒有帶符合 rules 的 filter，整個 query 會被拒絕（`permission-denied`）。

### 常用查詢

```ts
// PACKED 訂單（Coordinator）
query(collection(db, 'orders'), where('status', '==', 'PACKED'))

// 某訂單的 packages
query(collection(db, 'packages'), where('orderNo', '==', orderNo))

// 派送單的 tracking events
collection(db, 'dispatchOrders', dispatchNo, 'trackingEvents')
```

> 不要用 offset 分頁；用 `limit` + `startAfter`。  
> 不要做 full-text search；目前只支援精確搜尋。

---

## 5. 寫入資料（建議方式）

### 5.1 一律走 callable functions

```ts
import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';

const start = httpsCallable(functions, 'startPickList');
await start({ pickListNo: 'PL-20261030-0001', version: 1 });
```

優點：

- Server 驗證角色與狀態機
- 同一個 Firestore transaction
- 自動寫 audit log
- 自動處理 version、idempotency、counter、lock
- Client 不需要（也不能）直接寫 Firestore

### 5.2 主要 callables

| Callable | 用途 |
| --- | --- |
| `syncMyRole` | Google 登入後依 `allowedUsers` 設定 role claim；無記錄且 Email 已驗證時自助建立 CUSTOMER |
| `listAllowedUsers` | Manager：列出可登入的 Email／角色（`/manager/allowed-users`） |
| `upsertAllowedUser` | Manager：新增／停用允許登入的 Google 或 Email 帳號、指派多角色、同步 claims |
| `startPickList` | 開始揀貨 |
| `completePickList` | 完成揀貨（短揀） |
| `savePickListDraft` | 儲存／恢復 Packer 揀貨草稿 |
| `cancelPickList` | 取消 ASSIGNED／IN_PROGRESS 揀貨單 |
| `createPackage` | 建立包裝 |
| `addPackageItems` | 加入品項 |
| `sealPackage` | 封箱 |
| `voidPackage` | 作廢包裝、釋放數量、刪標籤 |
| `generateLabel` | 產生 A6 PDF（Code128＋QR）並上傳 Storage |
| `createDispatch` | 建立派送單（Idempotency-Key） |
| `assignCarrierFleet` | 分配承運商／車隊 |
| `cancelDispatch` | 交接前取消派送、釋放 package lock |
| `confirmHandover` | 確認交接（reservation 驗證＋扣庫存） |
| `searchDispatches` | 精確搜尋派送單 |
| `addTrackingEvent` | 手動新增追蹤事件（時間／狀態／座標驗證） |
| `createReturn` | 部分／全單退貨、累計已退量、回補庫存 |
| `receiveInbound` | 收貨（receiptNo 冪等、主檔驗證） |
| `putAway` | 上架到庫位（主檔驗證） |
| `submitCycleCount` | 送出盤點（PENDING） |
| `approveCycleCount` | Manager 核准／駁回盤點（阻擋 available < 0） |
| `adjustStock` | Manager 正負庫存調整（adjustmentId 冪等） |
| `upsertSku`／`upsertLocation` | Manager 主檔建立／更新 |
| `reserveOrder`／`releaseReservation` | 保留建立／釋放 |
| `reconcileInventory` | 庫存對帳；可套用 reserved／available 修正 |

### 5.3 為什麼不能直接寫

`database/firestore.rules` 對所有 client 寫入都是 `allow write: if false`。  
只有 Cloud Functions 的 Admin SDK 可以寫入。這樣才能保證：

- 不會繞過狀態機
- 不會重複交接
- 不會超賣
- 不會產生重複派送單
- audit log 完整

---

## 6. Seed 與重置

### 6.1 重建 Demo 資料

```bash
npm run seed        # emulator（demo-wms）
npm run seed:real   # 真實 wms-phase1-prod；需 GOOGLE_APPLICATION_CREDENTIALS／ADC
```

會建立：

- 4 個測試帳號（Packer／Coordinator／Manager／Staff）
- 6 張訂單（ALLOCATED／PICKED／PACKED／READY_TO_DISPATCH／DISPATCHED／ALLOCATED）
- 2 張揀貨單（`PL-20261030-0001`、`PL-20261030-0002`）
- 3 個 SKU／7 個庫位主檔（含 `RECEIVING`／`RETURNS`）
- 5 個 package、2 張派送單
- carriers／fleets／inventory（含庫位）／reservations／tracking events（含座標）
- 示範收貨單 `INB-20261030-0001`、待審批盤點 `CC-20261030-0001`
- counters（packageNo／dispatchNo）

Seed 會先清空 F 的 collections，再重建；可重複執行。

### 6.2 Emulator 重啟後

Firestore emulator 預設不保證重啟後保留資料；如果資料不見，重跑：

```bash
npm run seed
```

### 6.3 手動 export／import（可選）

```bash
firebase emulators:export ./seed-export --project demo-wms
firebase emulators:start --import=./seed-export --export-on-exit=./seed-export --project demo-wms
```

本專案預設的 `npm run emulators` 沒有加這兩個 flag；需要時自己加。

---

## 7. 手動編輯資料（只限本機）

### 7.1 Emulator UI

<http://localhost:4000/firestore> → 選 collection → Add document／Edit／Delete。

**風險**：

- 直接改 `status` 不會同步 order／package／dispatch
- 直接改 `version` 可能造成 `VERSION_CONFLICT`
- 直接改 counters 可能產生重複編號
- 直接改 inventory 可能讓交接失敗

> 手動改完如果不確定，跑 `npm run seed` 重置。

### 7.2 真 Firebase Console

- 目前只有 `wms-phase1-prod`；請只在測試資料上手改，不要改正式 demo 資料
- 改之前先確認相關 document 與 invariants
- 正式資料更正應走 callable／修正 script，不要直接改 production

---

## 8. 連到真 Firebase 專案

1. `wms-phase1-prod` 已建立（見 `docs/06`）
2. 更新 `.firebaserc` 的 project ID
3. 建立 `frontend/.env`（從 `frontend/.env.example`）：

```dotenv
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_USE_EMULATOR=false
VITE_FIREBASE_PROJECT_ID=wms-phase1-prod
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

4. 部署 rules／indexes：

```bash
firebase deploy --project dev --only firestore:rules,firestore:indexes,storage
```

5. 部署 Functions／Hosting：

```bash
npm run build
firebase deploy --project dev
```

> `frontend/src/lib/firebase.ts` 只在 `npm run dev` 時連 emulator；production build 會用 `frontend/.env` 的真專案。

---

## 9. 索引與查詢限制

- 單欄位查詢：Firestore 自動索引
- 複合查詢（`where` + `orderBy`、多個 `where`）：需要 `database/firestore.indexes.json` 的複合索引
- 部署索引：

```bash
firebase deploy --project dev --only firestore:indexes
```

- 沒有 JOIN；需要顯示的欄位要 denormalize（例如 pickLists 存 `orderNo`、packages 存 `orderNo`）
- 沒有 aggregate query；數量用 counter（`pickedQty`／`packagedQty`／`packedQty`）
- 沒有 full-text search；目前只做精確查詢（dispatchNo／orderNo／trackingNo）

---

## 10. 交易與一致性（重要）

| 機制 | 做法 |
| --- | --- |
| 唯一性 | document ID 用業務編號（`orders/{orderNo}`、`packages/{packageNo}`） |
| 一訂單一張有效派送單 | `activeDispatchByOrder/{orderNo}` lock doc |
| 一包裝一張有效派送單 | `packageDispatchLocks/{packageNo}` lock doc |
| 交接 exactly once | `cargoHandovers/{dispatchNo}` deterministic doc ID |
| 樂觀鎖 | `version` 欄位 + transaction |
| 冪等 | `idempotencyKeys/{key}` 存 requestHash + response |
| 單號 | `counters/{name}` transaction increment |
| 庫存扣減 | E 的 `assertReservation`／`planConsume`／`applyConsume` 使用同一個 transaction |
| 庫位一致性 | 收貨／上架／盤點審批／調整同步更新 `inventoryLocations` |
| 標籤 PDF | 先在 transaction 外產生並上傳 Storage，再進 transaction 更新 `labels`（外部 I/O 不可放 transaction） |

> Firestore transaction 要求**所有 read 在 write 之前**；不要在 transaction 內呼叫外部 HTTP。  
> `generateLabel` 的 PDF 產生／上傳刻意在 transaction 之前完成，transaction 內只重新驗證狀態並寫 metadata。

---

## 11. 常見錯誤

| 錯誤 | 原因 | 解法 |
| --- | --- | --- |
| `permission-denied` 讀取 | query 沒有帶符合 rules 的 filter | Packer 加 `assigneeId == uid`；Coordinator 加 status filter |
| `permission-denied` 寫入 | client 直接 `setDoc`／`updateDoc` | 改用 callable |
| `failed-precondition` | 狀態不允許 | 重新讀取目前狀態；用正確流程 |
| `aborted` / `VERSION_CONFLICT` | 資料被別人更新 | 重新 fetch，再帶新 version |
| `already-exists` | 重複交接／重複 package lock | 不要重試；顯示已完成 |
| `INSUFFICIENT_AVAILABLE_STOCK` | 庫存不足／庫位量不足 | 檢查 `inventory/{skuId}` 與 `inventoryLocations` |
| `找不到訂單的庫存保留紀錄` | `reservations/{orderNo}` 不存在 | 補 reservation 或重跑 seed |
| `標籤 PDF 上傳失敗` | Storage emulator 未啟動／bucket 權限 | 確認 `--only ...,storage` 與 `STORAGE_EMULATOR_HOST` |
| 查詢需要 index | 複合查詢缺少索引 | 部署 `database/firestore.indexes.json` 或看 console 的 index link |
| 資料不見 | emulator 重啟 | `npm run seed` |
| 手改後流程壞掉 | 直接改 status／version／counter | `npm run seed` 重置 |

---

## 12. 安全與備份

- Client 只讀；寫入只透過 callable（Admin SDK）
- `orderCosts` 只有 Manager 可讀；Packer 不可見成本
- Data Inspector 只有 Manager
- `allowedUsers/{email}` 控制誰可以登入；公司／員工由 Manager 的 `/manager/allowed-users` 頁與 `listAllowedUsers`／`upsertAllowedUser` callable 管理（停用會清除 custom claims、停用 Auth 帳號、撤銷 refresh token）；客戶第一次以已驗證 Google 登入時由 `syncMyRole` 自助建立 CUSTOMER（`selfProvisioned: true`）
- 真環境：
  - 設 budget alert
  - 定期 Firestore export（G 的 checklist）
  - 不要把 service account JSON 提交到 repo
  - 不要手改 production 資料

---

## 13. 快速指令

```bash
# 啟動資料庫 emulator
npm run emulators

# 重建 demo 資料
npm run seed

# 看資料
# http://localhost:4000/firestore
# http://localhost:5173/admin/data（Manager）

# 測試 rules
npm run test:rules

# 完整 API 流程（會改資料，跑完可再 seed）
npm run test:smoke

# 瀏覽器 E2E（自動 seed）
npm run test:e2e
```
