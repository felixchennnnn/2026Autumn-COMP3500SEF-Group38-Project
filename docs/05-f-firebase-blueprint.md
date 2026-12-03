# 05 — F 模組 Firebase 實作藍圖（React + Firestore + Cloud Functions）

> **2026-12-03 分工對照（9 人）**：A = Liu Ya Tao（Team Leader + F.2）、B = Yim Pak Him（需求）、C = Liu Yizhen（架構）、D = LO Hong Chun（資料）、E = Chang Ruining（登入／庫存）、F = Chen Heung Keun（F.1 後端／訂單／追蹤）、G = Lai Ching Lam（GitHub／CI／部署）、H = Liu Yueyuan（測試用例）、I = Chan Yat Fung（Bug／回歸）。本文件原有的 E／F／G 是舊模組標籤；完整分配與邊界見 [`14-contribution-plan.md`](./14-contribution-plan.md)。

| 項目 | 內容 |
| --- | --- |
| 階段 | Phase 2／3 — Firebase 實作基線 |
| 負責人 | F |
| 協作對象 | E（登入角色、庫存）、G（Firebase 專案、CI／部署） |
| 前端 | React 19 + TypeScript + Vite + React Router + TanStack Query + Ant Design 5 |
| 後端 | Firebase Cloud Functions v2（Node.js 22，Blaze） |
| 資料庫 | Cloud Firestore（Native mode） |
| 認證 | Firebase Authentication（Google provider）＋ custom claims RBAC |
| 檔案 | Cloud Storage（標籤 PDF） |
| 部署 | Firebase Hosting + Cloud Functions |
| 地圖 | Google Maps JavaScript API（P1，tracking 頁） |
| 測試 | Firebase Emulator Suite、Vitest、React Testing Library、`@firebase/rules-unit-testing` |
| 最後更新 | 2026-10-30 |

> 本文件**取代** [`04-f-module-blueprint.md`](./04-f-module-blueprint.md) §5–§8 的 PostgreSQL／Prisma／NestJS 實作細節。  
> `04` 的 §1–§4（範圍、角色權限、六個用例、狀態機、驗收條件）仍然有效，**不要重寫業務規則**。  
> `04` §5 的資料表名稱、§7 的 REST 端點、§8 的 `FOR UPDATE` 交易，改用本文件的 Firestore collections 與 callable functions。  
> **2026-11-11 實作更新**：標籤 PDF（pdfkit／bwip-js＋Storage）、Google Maps（`VITE_GOOGLE_MAPS_API_KEY` 開關）、E 的 `reservations`／`inventoryLocations`／`inboundReceipts`／`cycleCounts`／`stockAdjustments` 與 5 支 E callables 均已完成。  
> **2026-11-12 P1 更新**：新增 `skus`／`locations`／`returns` collections、`reserveOrder`／`releaseReservation`／`reconcileInventory`、`cancelPickList`／`cancelDispatch`／`voidPackage`／`createReturn` 與主檔 callables；master data 詳見 [`09-database-guide.md`](./09-database-guide.md)。實際狀態與測試結果以 [`07-f-implementation-status.md`](./07-f-implementation-status.md) 為準；本文件保留原設計契約。

---

## 0. 一句話架構

React SPA 用 Firebase Auth 登入；**讀取**直接走 Firestore SDK + security rules；**所有寫入與狀態轉換**走 Cloud Functions v2 的 callable functions，在 Firestore transaction 內完成，並用 deterministic document ID、lock document、version 欄位與 idempotency document 取代 PostgreSQL 的 unique constraint／`FOR UPDATE`／`Idempotency-Key`。

```text
┌──────────────────────────────┐
│ React SPA (Firebase Hosting) │
│ Auth / Firestore SDK /       │
│ callable functions / Storage │
└──────────────┬───────────────┘
               │
   ┌───────────┼────────────────────────────┐
   ▼           ▼                            ▼
Firebase     Cloud Functions v2          Cloud Storage
Auth         ├─ orders / fulfillment      └─ labels/{packageNo}.pdf
(Google)     ├─ dispatch / tracking
             ├─ inventory（E 的模組）
             └─ audit / idempotency
               │
               ▼
          Cloud Firestore
```

**不要做的事**

- 不要在 React 直接寫 Firestore（`addDoc`／`updateDoc`／`deleteDoc`）；所有 mutation 走 callable。
- 不要在 E 的 inventory 內另開 transaction；它必須接收 F 傳入的同一個 `Transaction`。
- 不要把成本欄位放在 `orders`；Packer 可讀 `orders`，成本要放 `orderCosts`（Manager only）。
- 不要把 `docs/04` 的 SQL schema 直接翻譯成 Firestore；先看 §4 的對照表。

---

## 1. Firebase 專案與環境（G 負責，F 需要知道）

### 1.1 專案

| 環境 | 用途 | 說明 |
| --- | --- | --- |
| `wms-dev` | 團隊共用開發／Demo | Firestore、Auth、Storage、Functions、Hosting |
| `wms-prod` | 最終提交 | 可選；若時間不足，至少用 `wms-dev` + emulator |
| Emulator Suite | 本機開發／CI | Auth、Firestore、Functions、Storage；不需要 Blaze |

- **Blaze plan**：Cloud Functions／Storage 部署需要 Blaze。設定 **budget alert**（例如每月 US$10），避免示範時產生費用。
- **Region**：Firestore 與 Functions 都用 `asia-east1`（台灣）；選定後不要改，Firestore region 不可變。
- **Firebase CLI**：`npm i -g firebase-tools`；`firebase login`；`firebase use dev`。
- **Node.js**：Functions runtime 20 或 22；本機 Node 20 LTS。
- **Java 21**：Firestore emulator 需要（firebase-tools 15 起不再支援 Java 17）。

### 1.2 啟用的服務

- Authentication → Sign-in method → **Google**。
- Authentication → Settings → Authorized domains：`localhost`、`wms-dev.web.app`、`wms-dev.firebaseapp.com`。
- Firestore Database → Native mode → `asia-east1`。
- Storage → `asia-east1`。
- Functions → 升級 Blaze。
- Hosting → 建 site。
- Google Maps JavaScript API → 建 API key，限制 HTTP referrer（localhost + Hosting domain）；**只放在前端 env，不要放 service account**。

### 1.3 `firebase.json` 建議

```json
{
  "firestore": {
    "rules": "database/firestore.rules",
    "indexes": "database/firestore.indexes.json"
  },
  "storage": {
    "rules": "database/storage.rules"
  },
  "functions": {
    "source": "functions",
    "runtime": "nodejs22"
  },
  "hosting": {
    "public": "frontend/dist",
    "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
    "rewrites": [{ "source": "**", "destination": "/index.html" }]
  },
  "emulators": {
    "auth": { "port": 9099 },
    "firestore": { "port": 8080 },
    "functions": { "port": 5001 },
    "storage": { "port": 9199 },
    "hosting": { "port": 5000 },
    "ui": { "enabled": true }
  }
}
```

### 1.4 Repo 結構（取代 docs/02 的 `apps/`）

```text
wms/
├─ frontend/                         # React + TS + Vite
│  ├─ src/
│  │  ├─ app/                   # router、providers、layout
│  │  ├─ features/
│  │  │  ├─ auth/
│  │  │  ├─ orders/
│  │  │  ├─ fulfillment/        # pick / pack / label
│  │  │  ├─ dispatch/
│  │  │  └─ tracking/
│  │  ├─ components/
│  │  ├─ lib/                   # firebase.ts、functions.ts、queryClient.ts
│  │  ├─ types/
│  │  └─ styles/
│  ├─ index.html
│  ├─ vite.config.ts
│  └─ package.json
├─ backend/                   # Cloud Functions v2（F + E）
│  ├─ src/
│  │  ├─ index.ts
│  │  ├─ core/                  # 純狀態機、validator（可單元測試）
│  │  ├─ modules/
│  │  │  ├─ orders/
│  │  │  ├─ fulfillment/
│  │  │  ├─ dispatch/
│  │  │  └─ tracking/
│  │  ├─ inventory/             # E：planConsume / applyConsume
│  │  └─ shared/                # AppError、idempotency、audit、roles
│  ├─ package.json
│  └─ tsconfig.json
├─ packages/
│  └─ shared/                   # enums、型別、zod schemas（web + functions 共用）
├─ seed/
│  ├─ seed.ts                   # Admin SDK；支援 emulator
│  └─ data/
├─ tests/
│  ├─ rules/                    # @firebase/rules-unit-testing
│  ├─ backend/                # emulator integration
│  └─ e2e/                      # Playwright（可選）
├─ database/firestore.rules
├─ database/firestore.indexes.json
├─ database/storage.rules
├─ firebase.json
├─ .firebaserc
├─ package.json                 # npm workspaces
└─ .github/workflows/ci.yml
```

> 不再有 `apps/api`、`prisma/`、`docker-compose.yml`、`infra/`。  
> `shared` 用 npm workspaces；functions 與 web 都 import 同一份 enum／型別／zod schema。  
> **部署注意**：Firebase CLI 只會安裝 `backend/` 的 dependencies；functions import `shared` 時，請在 `functions` 的 `predeploy` 用 esbuild／tsup 把 shared bundle 進 `lib/`，或把 shared 發佈成私有 package。不要假設 workspace symlink 在 deploy 時一定存在。

---

## 2. 角色與登入

### 2.1 角色 enum

```ts
export type Role =
  | 'WAREHOUSE_MANAGER'
  | 'WAREHOUSE_STAFF'
  | 'PACKER'
  | 'LOGISTICS_COORDINATOR';
```

### 2.2 Google 登入流程

1. 使用者在 `/login` 按「使用 Google 登入」。
2. React 呼叫 `signInWithPopup(auth, new GoogleAuthProvider())`。
3. 登入成功後，呼叫 callable `syncMyRole`：
   - 用 `request.auth.token.email` 查 `allowedUsers/{email}`。
   - 若不存在且 `email_verified == true`：自助建立 `CUSTOMER`（`selfProvisioned: true`），寫 audit log。
   - 若存在但 `active != true` → `permission-denied / EMAIL_NOT_ALLOWED`；停用帳號不會自助重建。
   - 公司／員工角色只能由 Manager 經 `upsertAllowedUser` 指派，不會自助取得。
   - 用 Admin SDK `setCustomUserClaims(uid, { role, roles })`。
   - upsert `users/{uid}`（`email`、`name`、`role`、`active`）。
4. 前端 `getIdToken(true)` 強制刷新 token，讀 `token.role`。
5. 依角色導向：Packer → `/packer/pick-lists`；Coordinator → `/coordinator/orders`；Manager → `/manager/overview`。

> **Emulator**：Auth emulator 支援模擬 Google popup（Add new account 後輸入 seed Email）；本機也可用 email／password。正式環境需在 Console 啟用 Google provider，見 [`docs/12`](./12-google-login.md)。  
> **不要**讓 client 自己寫 `users/{uid}` 的 `role`；role 只能由 Admin SDK／callable 設定。

### 2.3 `allowedUsers/{email}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `email` | string | doc ID 也是 email |
| `name` | string | 顯示名稱 |
| `role` | Role | 指派角色（legacy 預設角色） |
| `roles` | Role[] | 可切換的角色；自助開通為 `["CUSTOMER"]` |
| `active` | boolean | 停用即拒絕登入；停用後不能自助重建 |
| `selfProvisioned` | boolean | 客戶第一次 Google 登入自動建立時為 `true` |
| `companyId` / `companyName` | string | 公司角色必填 |
| `createdAt` | Timestamp | |

- 由 seed、Manager（`upsertAllowedUser`）或客戶自助開通（`syncMyRole`）建立；client 不可讀寫。
- 公司／員工帳號只由 Manager 建立；自助開通永遠是 `CUSTOMER`。

### 2.4 Security rules 的 role

```js
request.auth.token.role == 'PACKER'
```

- custom claims 未設定時，所有寫入與大部分讀取都會被拒絕。
- `syncMyRole` 是唯一允許「已登入但尚無 role」的 callable。

---

## 3. Firestore 資料模型

### 3.1 命名與通用規則

- Collection／field 一律 **camelCase**；API（callable）也是 camelCase。
- 時間用 Firestore `Timestamp`；DB 存 UTC，前端以 `Asia/Taipei` 顯示。
- 可變聚合根有 `version: number`，每次 mutation +1。
- 所有文件有 `createdAt`、`updatedAt`（`FieldValue.serverTimestamp()`）。
- 金額／成本**不放在 F 的文件**；需要時放 `orderCosts`（Manager only）。
- Document ID 使用業務編號（`orderNo`、`pickListNo`、`packageNo`、`dispatchNo`），唯一性由 Firestore 保證。

### 3.2 Collection 總覽

```text
users/{uid}
allowedUsers/{email}

orders/{orderNo}
  items/{skuId}
orderCosts/{orderNo}                 # Manager only

pickLists/{pickListNo}
  items/{skuId}_{locationCode}

packages/{packageNo}
  items/{skuId}
labels/{packageNo}                   # doc ID = packageNo → 一個包裝一個標籤

carriers/{carrierId}
fleets/{fleetId}

dispatchOrders/{dispatchNo}
  packages/{packageNo}
  trackingEvents/{eventId}
cargoHandovers/{dispatchNo}          # doc ID = dispatchNo → exactly once
activeDispatchByOrder/{orderNo}      # 一張訂單只能有一張有效派送單
packageDispatchLocks/{packageNo}     # 一個包裝只能在一張有效派送單

idempotencyKeys/{key}
uniqueKeys/{key}                     # trackingNo 等少數唯一值
counters/{name}                      # packageNo / dispatchNo 序號
auditLogs/{autoId}
```

### 3.3 各 collection 欄位

#### `orders/{orderNo}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `orderNo` | string | 冗餘；doc ID 已是 orderNo |
| `status` | OrderStatus | `CREATED`／`ALLOCATED`／`PICKING`／`PICKED`／`PACKED`／`READY_TO_DISPATCH`／`DISPATCHED`／`DELIVERED`／`CANCELLED` |
| `customerName` | string | 去識別化顯示 |
| `warehouseId` | string | MVP 單倉，固定 `WH-01` |
| `hasShortage` | boolean | 短揀時 true |
| `version` | number | 初始 1 |
| `createdAt`／`updatedAt` | Timestamp | |

#### `orders/{orderNo}/items/{skuId}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `orderItemId` | string | = skuId（同一訂單同一 SKU 一行） |
| `skuId`／`skuCode`／`name` | string | |
| `requiredQty` | number | 需求數量 |
| `pickedQty` | number | 完成揀貨後寫入 |
| `packagedQty` | number | 已放入任何 package（OPEN＋sealed）的數量；用於 over-pack 檢查 |
| `packedQty` | number | 已封箱（PACKED／LABELED）的數量；用於訂單 `PACKED` 判斷 |

> `packagedQty` 與 `packedQty` 是兩個不同的 counter，原因見 §5「包裝與封箱」。  
> `pickedQty`、`packagedQty`、`packedQty` 必須在同一個 transaction 內更新。

#### `orderCosts/{orderNo}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `currency` | string | `TWD` |
| `items` | `{ skuId, unitCost, totalCost }[]` | |
| `totalCost` | number | |

- Security rules 只准 `WAREHOUSE_MANAGER` 讀；Packer／Coordinator 完全看不到。

#### `pickLists/{pickListNo}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `pickListNo` | string | doc ID |
| `orderNo` | string | denormalize |
| `assigneeId` | string | Packer uid |
| `assigneeName` | string | denormalize |
| `status` | PickListStatus | `ASSIGNED`／`IN_PROGRESS`／`COMPLETED`／`CANCELLED` |
| `startedAt`／`completedAt` | Timestamp/null | |
| `version` | number | |

#### `pickLists/{pickListNo}/items/{skuId}_{locationCode}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `orderItemId` | string | = skuId |
| `skuCode`／`name` | string | denormalize |
| `locationCode` | string | 儲位 |
| `requiredQty` | number | |
| `pickedQty` | number | 完成時寫入 |
| `shortQty` | number | 短揀數量 |
| `shortageReason` | string/null | 短揀必填（枚舉＋備註可合併成字串） |

- 同一 SKU 多儲位 → 多行；完成時彙總到 `orders/{orderNo}/items/{skuId}.pickedQty`。
- doc ID 用 `${skuId}_${locationCode}`，天然唯一。

#### `packages/{packageNo}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `packageNo` | string | doc ID；也是 barcode |
| `orderNo` | string | denormalize |
| `status` | PackageStatus | `OPEN`／`PACKED`／`LABELED`／`VOID` |
| `note` | string | SRS 3.1.2 的 free-form packing note |
| `weightKg`／`lengthCm`／`widthCm`／`heightCm` | number/null | |
| `sealedAt` | Timestamp/null | |
| `version` | number | |

#### `packages/{packageNo}/items/{skuId}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `orderItemId` | string | = skuId |
| `qty` | number | > 0 |

- 同一 package 同一 orderItem 一行；doc ID = skuId。
- 跨 package 的總和由 `orders/{orderNo}/items/{skuId}.packagedQty`／`packedQty` 控制。

#### `labels/{packageNo}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `packageNo` | string | doc ID |
| `barcode` | string | = packageNo（Code128） |
| `format` | string | `PDF_A6_CODE128_QR` |
| `pdfPath` | string | `labels/{packageNo}.pdf` |
| `printedAt` | Timestamp | 最後列印時間 |
| `reprintCount` | number | 重印次數 |
| `createdAt`／`updatedAt` | Timestamp | |

- 一個 package 只有一個 label doc；重印只 `reprintCount++`，barcode 不變。
- PDF 由 Cloud Function 產生後上傳 Storage；transaction 內只寫 label metadata。

#### `carriers/{carrierId}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `code`／`name` | string | |
| `active` | boolean | |
| `createdAt`／`updatedAt` | Timestamp | |

#### `fleets/{fleetId}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `carrierId` | string | FK |
| `plateNo` | string | 唯一（seed 控制） |
| `driverName`／`driverPhone` | string | |
| `active` | boolean | |

#### `dispatchOrders/{dispatchNo}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `dispatchNo` | string | doc ID；格式 `DSP-YYYYMMDD-####` |
| `orderNo` | string | MVP 一單一訂單 |
| `status` | DispatchStatus | `CREATED`／`ASSIGNED`／`HANDED_OVER`／`IN_TRANSIT`／`DELIVERED`／`EXCEPTION`／`CANCELLED`／`RETURNED`(P1) |
| `carrierId`／`carrierName` | string/null | assign 時 denormalize |
| `fleetId`／`plateNo` | string/null | assign 時 denormalize |
| `pickupAt` | Timestamp/null | 新 sequence diagram 的 pickup time |
| `trackingNo` | string/null | 外部追蹤號；uniqueKeys 控制 |
| `handedOverAt` | Timestamp/null | |
| `version` | number | |
| `createdAt`／`updatedAt` | Timestamp | |

#### `dispatchOrders/{dispatchNo}/packages/{packageNo}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `packageNo` | string | doc ID |
| `active` | boolean | MVP 建立後 true |
| `addedAt` | Timestamp | |

#### `dispatchOrders/{dispatchNo}/trackingEvents/{eventId}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `status` | TrackingEventStatus | `PICKED_UP`／`IN_TRANSIT`／`OUT_FOR_DELIVERY`／`DELIVERED`／`EXCEPTION`／`RETURNED`(P1) |
| `location` | string | |
| `description` | string | |
| `occurredAt` | Timestamp | 時間軸排序 |
| `source` | string | `MANUAL`／`SEED`／`CARRIER` |
| `externalEventId` | string/null | 有值時用 deterministic doc ID |
| `createdAt` | Timestamp | |

- append-only；更正以新增事件處理。
- 有 `externalEventId` 時 doc ID = `${source}_${externalEventId}`，避免重複匯入。

#### `cargoHandovers/{dispatchNo}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `dispatchNo` | string | doc ID → exactly once |
| `orderNo` | string | |
| `confirmedBy` | string | Coordinator uid |
| `receiverName` | string | 必填 |
| `handoverAt` | Timestamp | |
| `note` | string/null | |
| `hasDiscrepancy` | boolean | sequence diagram 的 discrepancy flag |
| `discrepancyNote` | string/null | `hasDiscrepancy == true` 時必填 |
| `signaturePath` | string/null | P1 |
| `createdAt` | Timestamp | |

#### `activeDispatchByOrder/{orderNo}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `orderNo` | string | doc ID |
| `dispatchNo` | string | |
| `active` | boolean | MVP 建立後 true；P1 cancel 才 false |
| `updatedAt` | Timestamp | |

- 防止同一訂單建立第二張有效派送單。
- 由 `createDispatch` 在同一個 transaction 內 create；client 不可寫。

#### `packageDispatchLocks/{packageNo}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `packageNo` | string | doc ID |
| `dispatchNo` | string | |
| `active` | boolean | |
| `updatedAt` | Timestamp | |

- 防止同一包裝被兩張派送單選取。
- 由 `createDispatch` 在同一 transaction 內 create；client 不可寫。

#### `idempotencyKeys/{key}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `key` | string | doc ID；client 產生 UUID |
| `uid` | string | 呼叫者 |
| `endpoint` | string | `createDispatch`／`confirmHandover`／… |
| `requestHash` | string | SHA-256(canonical JSON) |
| `response` | object | 第一次成功的 response |
| `createdAt` | Timestamp | |
| `expiresAt` | Timestamp | TTL 清理；例如 24 小時 |

#### `uniqueKeys/{key}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `type` | string | `trackingNo` 等 |
| `value` | string | |
| `entityId` | string | |
| `createdAt` | Timestamp | |

- 用於沒有天然 doc ID 的唯一值（主要 `trackingNo`）。
- 在 transaction 內 `tx.create()`；已存在 → 409。

#### `counters/{name}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `value` | number | |
| `updatedAt` | Timestamp | |

- 範例：`counters/package-20261030`、`counters/dispatch-20261030`。
- 在 transaction 內讀取＋`FieldValue.increment(1)`；不要用 query count。

#### `auditLogs/{autoId}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `actorUid`／`actorRole` | string | |
| `action` | string | `PICK_STARTED`／`PICK_COMPLETED`／`PACKAGE_SEALED`／`LABEL_PRINTED`／`DISPATCH_CREATED`／`DISPATCH_ASSIGNED`／`HANDOVER_CONFIRMED`／… |
| `entityType`／`entityId` | string | |
| `before`／`after` | object/null | 只放必要欄位，不要放成本／個資 |
| `requestId` | string | callable request ID 或自行產生 |
| `createdAt` | Timestamp | |

#### `users/{uid}`

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `email`／`name` | string | |
| `role` | Role | 與 custom claim 同步 |
| `active` | boolean | |
| `createdAt`／`updatedAt` | Timestamp | |

### 3.4 狀態 enum（與 docs/04 相同）

```ts
export type OrderStatus =
  | 'CREATED' | 'ALLOCATED' | 'PICKING' | 'PICKED'
  | 'PACKED' | 'READY_TO_DISPATCH' | 'DISPATCHED'
  | 'DELIVERED' | 'CANCELLED';

export type PickListStatus =
  | 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export type PackageStatus =
  | 'OPEN' | 'PACKED' | 'LABELED' | 'VOID';

export type DispatchStatus =
  | 'CREATED' | 'ASSIGNED' | 'HANDED_OVER' | 'IN_TRANSIT'
  | 'DELIVERED' | 'EXCEPTION' | 'CANCELLED' | 'RETURNED';

export type TrackingEventStatus =
  | 'PICKED_UP' | 'IN_TRANSIT' | 'OUT_FOR_DELIVERY'
  | 'DELIVERED' | 'EXCEPTION' | 'RETURNED';
```

### 3.5 docs/04 SQL table → Firestore 對照

| docs/04 table | Firestore |
| --- | --- |
| `orders` | `orders/{orderNo}` |
| `order_items` | `orders/{orderNo}/items/{skuId}` |
| `pick_lists` | `pickLists/{pickListNo}` |
| `pick_list_items` | `pickLists/{pickListNo}/items/{skuId}_{locationCode}` |
| `packages` | `packages/{packageNo}` |
| `package_items` | `packages/{packageNo}/items/{skuId}` |
| `labels` | `labels/{packageNo}` |
| `carriers` | `carriers/{carrierId}` |
| `fleets` | `fleets/{fleetId}` |
| `dispatch_orders` | `dispatchOrders/{dispatchNo}` |
| `dispatch_packages` | `dispatchOrders/{dispatchNo}/packages/{packageNo}` |
| `cargo_handovers` | `cargoHandovers/{dispatchNo}` |
| `tracking_events` | `dispatchOrders/{dispatchNo}/trackingEvents/{eventId}` |
| `idempotency_keys` | `idempotencyKeys/{key}` |
| `audit_logs` | `auditLogs/{autoId}` |
| （新增） | `orderCosts`、`activeDispatchByOrder`、`packageDispatchLocks`、`uniqueKeys`、`counters`、`users`、`allowedUsers` |

### 3.6 重要不變量（service 內驗證，不是 DB constraint）

```text
sum(package_items.qty for an orderItem) <= order_items.pickedQty      # 用 packagedQty
order_items.pickedQty <= order_items.requiredQty
shortQty + pickedQty = requiredQty（完成時）
order_items.packedQty = 已封箱的數量；全部等於 pickedQty → order PACKED
一個 package 最多一張 active dispatch
一個 dispatch 最多一筆 handover
dispatch.status = HANDED_OVER 時，所有 packages 必須 LABELED
```

### 3.7 複合索引（`database/firestore.indexes.json`）

```json
{
  "indexes": [
    {
      "collectionGroup": "orders",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "pickLists",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "assigneeId", "order": "ASCENDING" },
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "packages",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "orderNo", "order": "ASCENDING" },
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "dispatchOrders",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "dispatchOrders",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "carrierId", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "fleets",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "carrierId", "order": "ASCENDING" },
        { "fieldPath": "active", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "auditLogs",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "entityType", "order": "ASCENDING" },
        { "fieldPath": "entityId", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    }
  ],
  "fieldOverrides": []
}
```

> 單欄位查詢（例如 `where('orderNo', '==', ...)`、`where('trackingNo', '==', ...)`）用 Firestore 自動索引；不需要放進這份 JSON。  
> 若前端要同時 `where('status', 'in', [...])` + `orderBy('createdAt')`，就必須有上表的複合索引。

---

## 4. PostgreSQL 機制 → Firestore 做法

| docs/04 的機制 | Firebase 版做法 |
| --- | --- |
| `UNIQUE(order_no)` | doc ID = `orderNo` |
| `UNIQUE(package_no)` | doc ID = `packageNo` |
| `UNIQUE(dispatch_no)` | doc ID = `dispatchNo` |
| `cargo_handovers.dispatch_id UNIQUE` | doc ID = `dispatchNo` |
| partial unique「一訂單一張有效派送單」 | `activeDispatchByOrder/{orderNo}` lock doc |
| partial unique「一包裝一張有效派送單」 | `packageDispatchLocks/{packageNo}` lock doc |
| `SELECT ... FOR UPDATE` | `db.runTransaction` + read-check-write；衝突自動 retry |
| `version` 樂觀鎖 | `version` 欄位 + transaction 內 compare／increment |
| `Idempotency-Key UNIQUE` | `idempotencyKeys/{key}` doc（requestHash + response） |
| `COUNT(*) + 1` 產生單號 | `counters/{name}` doc + transaction increment |
| JOIN order／customer | denormalize `orderNo`、`customerName` 到 pickLists／packages／dispatchOrders |
| `SUM(package_items.qty)` | `orderItems.packagedQty`／`packedQty` counters |
| `CHECK` constraints | Functions validator + 單元／整合測試 |
| 欄位級權限（成本） | 獨立 `orderCosts/{orderNo}` |
| `audit_logs` | `auditLogs/{autoId}` |

> **核心原則**：唯一性放 document ID；併發放 transaction + version；彙總放 counter；權限放 security rules + callable function。

---

## 5. 交易設計（實作指引）

### 5.1 共通規則

1. **所有 read 必須在任何 write 之前**（Firestore transaction 硬性限制）。
2. 所有 mutation 都要先檢查：
   - 呼叫者角色（`request.auth.token.role`）。
   - 資源存在。
   - 目前狀態允許該 action（狀態機）。
   - `version` 相符（若該聚合根有 version）。
3. 所有 audit／idempotency 寫入都在同一個 transaction。
4. 不要 catch 後吞掉錯誤；transaction callback 拋錯即 rollback。
5. 外部 I/O（PDF 產生、Storage 上傳、通知）放在 transaction **之後**。
6. 每次 mutation 回傳 `{ data: ... }`；錯誤用 `HttpsError`，`details.code` 放 docs/03 的錯誤碼。

### 5.2 `startPickList`

```text
READ:
  pickLists/{pickListNo}
  orders/{orderNo}
VALIDATE:
  role == PACKER
  pickList.assigneeId == uid
  pickList.status == ASSIGNED
  pickList.version == input.version
  order.status == ALLOCATED
WRITE:
  pickList.status = IN_PROGRESS, startedAt = now, version++
  order.status = PICKING
  auditLogs
```

- 重複呼叫 → `INVALID_STATE`（409）。
- 不是 assignee → `FORBIDDEN`（403）。

### 5.3 `completePickList`

```text
READ:
  idempotencyKeys/{key}（可選）
  pickLists/{pickListNo}
  pickLists/{pickListNo}/items/*（query）
  orders/{orderNo}
  orders/{orderNo}/items/*（query）
VALIDATE:
  role == PACKER, assignee == uid
  pickList.status == IN_PROGRESS
  pickList.version == input.version
  order.status == PICKING
  每一行都存在；pickedQty + shortQty == requiredQty
  0 <= pickedQty <= requiredQty；shortQty >= 0
  shortQty > 0 時 shortageReason 必填
  不可有未處理的行
WRITE:
  update pickListItems
  orderItems.pickedQty = sum(對應 pickListItems)
  pickList.status = COMPLETED, completedAt = now, version++
  order.status = PICKED, hasShortage = any(shortQty > 0)
  auditLogs
  idempotencyKeys（若有 key）
```

- 兩個並行完成：transaction 衝突後 retry，第二個看到 `COMPLETED` → `INVALID_STATE`。
- 超揀 → `PICK_QTY_EXCEEDED`（409），不寫任何資料。
- 短揀 → 成功，`hasShortage = true`。

### 5.4 `createPackage` / `addPackageItems` / `sealPackage`

#### `createPackage`

```text
READ: orders/{orderNo}; counters/package-YYYYMMDD
VALIDATE: role PACKER; order.status == PICKED
WRITE: packages/{packageNo} status OPEN; counter++; audit
```

#### `addPackageItems`

```text
READ:
  packages/{packageNo}
  packages/{packageNo}/items/*
  orders/{orderNo}/items/*（要更新的 orderItem）
VALIDATE:
  package.status == OPEN
  package.version == input.version
  package.orderNo == orderNo
  qty > 0
  orderItem.packagedQty + qty <= orderItem.pickedQty
WRITE:
  packages/{packageNo}/items/{skuId} set/merge
  orderItem.packagedQty += qty
  package.version++
  audit
```

- 超過已揀量 → `PACK_QTY_EXCEEDED`（409）。
- `packagedQty` 包含 OPEN package；用於「跨包裝總和 ≤ 已揀量」。

#### `sealPackage`

```text
READ:
  packages/{packageNo}
  packages/{packageNo}/items/*
  orders/{orderNo}/items/*
VALIDATE:
  package.status == OPEN
  package.version == input.version
  package 至少一個 item
WRITE:
  package.status = PACKED, sealedAt = now, version++
  for each item: orderItem.packedQty += qty
  if 所有 orderItem.packedQty == pickedQty → order.status = PACKED
  audit
```

- 空包裝 → `VALIDATION_ERROR`（400）。
- 封箱後不可再加／移除品項（P1 才做 VOID 重建）。

> **為什麼有兩個 counter**：`packagedQty` 在加入品項時增加，確保跨 package 不超揀；`packedQty` 在封箱時才增加，確保訂單只有在所有品項都封箱後才變 `PACKED`。

### 5.5 `generateLabel`

```text
READ:
  packages/{packageNo}
  labels/{packageNo}
  orders/{orderNo}
  activeDispatchByOrder/{orderNo}（若已有 dispatch，標籤要印 dispatchNo）
VALIDATE:
  package.status in [PACKED, LABELED]
  package 至少一個 item
WRITE（transaction）:
  if label 不存在: create labels/{packageNo} { barcode: packageNo, format, ... }
  package.status = LABELED, version++
  label.reprintCount++（若已存在）
  audit
AFTER transaction:
  產生 PDF（Code128 + QR + packageNo/orderNo/dispatchNo/目的地/件數）
  上傳 Storage labels/{packageNo}.pdf
  update label.pdfPath / printedAt
回傳 { barcode, pdfUrl, reprintCount }
```

- 重複呼叫回同一 barcode；不產生第二個有效標籤。
- PDF 產生失敗 → 交易已成功，重試即可；不要 rollback 標籤。
- 已交接的包裝仍可重印；barcode 不變。

### 5.6 `createDispatch`（最重要之一）

```text
READ:
  idempotencyKeys/{key}
  orders/{orderNo}
  packages/{packageNo}（逐個）
  packages query: orderNo == orderNo && status == LABELED（確認「全部已標籤包裝」）
  activeDispatchByOrder/{orderNo}
  packageDispatchLocks/{packageNo}（逐個）
  carriers/{carrierId}、fleets/{fleetId}（若有提供）
  counters/dispatch-YYYYMMDD
  uniqueKeys/trackingNo_{trackingNo}（若有 trackingNo）
VALIDATE:
  role COORDINATOR
  idempotency key 未使用，或 requestHash 相同 → 回傳第一次 response
  order.status == PACKED
  packageNos 非空；每個 package 存在、屬於同一 order、status == LABELED
  packageNos == 該 order 所有 LABELED package（MVP 不允許部分派送）
  activeDispatchByOrder 不存在／inactive
  每個 packageDispatchLock 不存在／inactive
  carrier／fleet active；fleet.carrierId == carrierId
WRITE:
  dispatchNo = DSP-YYYYMMDD-####（counter）
  create dispatchOrders/{dispatchNo} status = CREATED（或 ASSIGNED 若已選 carrier/fleet）
  create dispatchOrders/{dispatchNo}/packages/{packageNo} 每個 package
  create activeDispatchByOrder/{orderNo}
  create packageDispatchLocks/{packageNo} 每個 package
  order.status = READY_TO_DISPATCH
  create uniqueKeys（trackingNo，若有）
  audit
  idempotencyKeys
```

- 同一 package 被兩張派送單選取 → 只有一張成功；另一張 `PACKAGE_ALREADY_DISPATCHED`（409）。
- 同一個 Idempotency-Key 重送 → 同一張派送單、相同 response。
- 未標籤包裝 → `PACKAGE_NOT_LABELED`（409）。
- 跨訂單 → `MULTI_ORDER_NOT_SUPPORTED`（400）。
- 只選部分包裝 → `PARTIAL_DISPATCH_NOT_SUPPORTED`（400）。
- 訂單已 `READY_TO_DISPATCH` 或之後 → `INVALID_STATE`（409）。

### 5.7 `assignCarrierFleet`

```text
READ:
  dispatchOrders/{dispatchNo}
  carriers/{carrierId}
  fleets/{fleetId}
VALIDATE:
  role COORDINATOR
  dispatch.status in [CREATED, ASSIGNED]
  dispatch.version == input.version
  carrier.active == true；fleet.active == true
  fleet.carrierId == carrierId
WRITE:
  dispatch.carrierId / carrierName / fleetId / plateNo / pickupAt
  dispatch.status = ASSIGNED
  dispatch.version++
  audit
```

- 交接前可重新分配；交接後 → `INVALID_STATE`。
- 舊 version → `VERSION_CONFLICT`（409）。
- 車隊不屬於承運商 → `FLEET_CARRIER_MISMATCH`（400）。

### 5.8 `confirmHandover`（最重要的交易）

```ts
export const confirmHandover = onCall(async (req) => {
  requireRole(req, 'LOGISTICS_COORDINATOR');
  const {
    dispatchNo, receiverName, note, hasDiscrepancy, discrepancyNote,
    version, idempotencyKey,
  } = req.data;

  return db.runTransaction(async (tx) => {
    // ---------- 1. 全部 read ----------
    const idemRef = db.doc(`idempotencyKeys/${idempotencyKey}`);
    const idem = await tx.get(idemRef);
    const requestHash = sha256(canonicalJson(req.data));
    if (idem.exists) {
      if (idem.get('requestHash') !== requestHash) {
        throw new HttpsError('already-exists', 'IDEMPOTENCY_KEY_REUSED');
      }
      return idem.get('response');
    }

    const dispatchRef = db.doc(`dispatchOrders/${dispatchNo}`);
    const dispatch = await tx.get(dispatchRef);
    if (!dispatch.exists) throw new HttpsError('not-found', 'NOT_FOUND');
    if (dispatch.get('status') !== 'ASSIGNED') {
      throw new HttpsError('failed-precondition', 'INVALID_STATE', {
        currentStatus: dispatch.get('status'),
      });
    }
    if (dispatch.get('version') !== version) {
      throw new HttpsError('aborted', 'VERSION_CONFLICT', {
        currentVersion: dispatch.get('version'),
      });
    }

    const pkgSnaps = await tx.get(
      dispatchRef.collection('packages').where('active', '==', true),
    );
    // 注意：同一 skuId 可能出現在多個 package；傳給 E 前要先按 skuId 加總。
    const items = new Map<string, number>();
    for (const p of pkgSnaps.docs) {
      const pkgRef = db.doc(`packages/${p.id}`);
      const pkg = await tx.get(pkgRef);
      if (pkg.get('status') !== 'LABELED') {
        throw new HttpsError('failed-precondition', 'PACKAGE_NOT_LABELED', {
          packageNo: p.id,
        });
      }
      const itemSnaps = await tx.get(pkgRef.collection('items'));
      for (const item of itemSnaps.docs) {
        const qty = item.get('qty') as number;
        items.set(item.id, (items.get(item.id) ?? 0) + qty);
      }
    }

    const handoverRef = db.doc(`cargoHandovers/${dispatchNo}`);
    const handover = await tx.get(handoverRef);
    if (handover.exists) {
      throw new HttpsError('already-exists', 'HANDOVER_ALREADY_COMPLETED');
    }

    const orderNo = dispatch.get('orderNo');
    const orderRef = db.doc(`orders/${orderNo}`);
    const order = await tx.get(orderRef);
    if (!order.exists) throw new HttpsError('not-found', 'NOT_FOUND');

    const plan = await inventory.planConsume(tx, {
      dispatchNo,
      orderNo,
      items: Array.from(items, ([skuId, qty]) => ({ skuId, qty })),
    });

    // ---------- 2. 全部 write ----------
    inventory.applyConsume(tx, plan);

    tx.create(handoverRef, {
      dispatchNo,
      orderNo,
      confirmedBy: req.auth!.uid,
      receiverName,
      handoverAt: FieldValue.serverTimestamp(),
      note: note ?? null,
      hasDiscrepancy: hasDiscrepancy ?? false,
      discrepancyNote: discrepancyNote ?? null,
      signaturePath: null,
      createdAt: FieldValue.serverTimestamp(),
    });

    tx.update(dispatchRef, {
      status: 'HANDED_OVER',
      handedOverAt: FieldValue.serverTimestamp(),
      version: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.update(orderRef, {
      status: 'DISPATCHED',
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.create(db.collection('auditLogs').doc(), {
      actorUid: req.auth!.uid,
      actorRole: 'LOGISTICS_COORDINATOR',
      action: 'HANDOVER_CONFIRMED',
      entityType: 'dispatchOrder',
      entityId: dispatchNo,
      before: { status: 'ASSIGNED', version },
      after: { status: 'HANDED_OVER', version: version + 1 },
      requestId: req.rawRequest?.headers?.['x-request-id'] ?? null,
      createdAt: FieldValue.serverTimestamp(),
    });

    const response = {
      dispatchNo,
      status: 'HANDED_OVER',
      orderStatus: 'DISPATCHED',
      handoverAt: new Date().toISOString(),
    };
    tx.set(idemRef, {
      key: idempotencyKey,
      uid: req.auth!.uid,
      endpoint: 'confirmHandover',
      requestHash,
      response,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromMillis(Date.now() + 24 * 3600 * 1000),
    });

    return response;
  });
});
```

**必守規則**

- 所有 `tx.get` 在 `tx.create`／`tx.update` 之前；`inventory.planConsume` 只做 read，`applyConsume` 只做 write。
- `cargoHandovers/{dispatchNo}` 是 deterministic doc ID → exactly once。
- 重複非冪等請求 → `HANDOVER_ALREADY_COMPLETED`（409）。
- 同一個 Idempotency-Key 重送 → 回傳第一次 response，庫存只扣一次。
- 庫存不足 → E 的 `planConsume` 拋 `INSUFFICIENT_AVAILABLE_STOCK`，整個 transaction rollback。
- 交易內不要呼叫外部 HTTP／PDF／通知。

### 5.9 `addTrackingEvent`（P1）

```text
READ: dispatchOrders/{dispatchNo}; trackingEvents（若 externalEventId）
VALIDATE:
  role MANAGER
  status 轉換合法（PICKED_UP → IN_TRANSIT；DELIVERED → DELIVERED；EXCEPTION → EXCEPTION；OUT_FOR_DELIVERY／IN_TRANSIT → IN_TRANSIT）
WRITE:
  create trackingEvents/{eventId}
  update dispatchOrders.status（依事件）
  order.status = DELIVERED（若事件 DELIVERED）
  audit
```

- append-only；不修改歷史事件。
- `externalEventId` 存在時 doc ID = `${source}_${externalEventId}`，重複匯入 → `already-exists`。

### 5.10 `searchDispatches`（P0，唯讀 callable）

```text
ROLE: COORDINATOR / MANAGER / PACKER
INPUT:
  { dispatchNo?: string, orderNo?: string, trackingNo?: string, limit?: number }
VALIDATE:
  至少一個搜尋條件；limit 預設 20，最大 50
READ:
  dispatchNo → dispatchOrders/{dispatchNo}
  orderNo → dispatchOrders where orderNo == ...
  trackingNo → dispatchOrders where trackingNo == ...
  （多條件時取交集；不要做 full-text / LIKE）
OUTPUT:
  { data: [{ dispatchNo, orderNo, status, carrierName, plateNo,
             trackingNo, handedOverAt, updatedAt }] }
  依角色最小化欄位：Packer 不回傳 driver phone、customer 聯絡資訊
ERROR:
  FORBIDDEN / VALIDATION_ERROR
```

- 這是唯一用 callable 做的「讀取」；一般列表／詳情仍用 Firestore SDK + rules。
- 搜尋結果的 `dispatchNo` 再用 SDK 讀詳情與 `trackingEvents`。
- 分頁 cursor 可 P1 再加；MVP 用 `limit`。

---

## 6. 與 E 的 InventoryPort 契約

### 6.1 介面

```ts
import type { Transaction } from 'firebase-admin/firestore';

export interface ConsumeInput {
  dispatchNo: string;
  orderNo: string;
  /**
   * F 已按 skuId 彙總（同一 SKU 可能出現在多個 package）。
   * E 的實作不要再假設 items 的 skuId 唯一；若未彙總，請自行加總。
   */
  items: { skuId: string; qty: number }[];
}

/** E 的實作決定內容；F 不應直接讀寫 inventory collection */
export interface ConsumePlan {
  readonly _brand: 'ConsumePlan';
}

export interface InventoryPort {
  /** 只做 tx.get；回傳待寫入的 plan。不得 write。 */
  planConsume(tx: Transaction, input: ConsumeInput): Promise<ConsumePlan>;

  /** 只做 tx.update / tx.set；不得 read。 */
  applyConsume(tx: Transaction, plan: ConsumePlan): void;

  /** 交接前驗證保留仍有效（可選） */
  assertReservation(tx: Transaction, orderNo: string): Promise<void>;
}
```

### 6.2 實作位置

- `backend/src/inventory/inventory.port.ts`（介面，E 提供）
- `backend/src/inventory/inventory.service.ts`（E 實作）
- F 在 `backend/src/modules/dispatch/handover.service.ts` import；**不要**呼叫另一支 Cloud Function。

### 6.3 E 的資料模型（建議）

```text
inventory/{skuId}
  onHand: number
  reserved: number
  available: number       # onHand - reserved
  updatedAt: Timestamp

reservations/{orderNo}_{skuId}
  orderNo, skuId, qty, status, createdAt

stockMovements/{autoId}
  skuId, type, qty, refType, refId, before, after, createdAt
```

- `consumeForDispatch` 在 `applyConsume`：
  - `onHand -= qty`
  - `reserved -= qty`
  - `available = onHand - reserved`
  - 寫 `stockMovements`（type `DISPATCH`，ref = dispatchNo）
- 驗證：`reserved >= qty`、`onHand >= qty`；不足 → `INSUFFICIENT_AVAILABLE_STOCK`，讓 F 的 transaction rollback。
- E 不可在 `planConsume` 內 write；不可在 `applyConsume` 內 read。

### 6.4 契約測試

- 交接成功 → `onHand` 減少、`reserved` 釋放、`stockMovements` 有 `DISPATCH`。
- 庫存不足 → `confirmHandover` 409，dispatch 仍 `ASSIGNED`，`cargoHandovers` 不存在。
- 重複交接 → 庫存只扣一次。
- 短揀 → 只扣實際包裝／交接數量（不是 requiredQty）。

---

## 7. Security rules

### 7.1 `database/firestore.rules` 草稿

```js
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    function signedIn() { return request.auth != null; }
    function role() { return request.auth.token.role; }
    function isManager() { return role() == 'WAREHOUSE_MANAGER'; }
    function isStaff() { return role() == 'WAREHOUSE_STAFF'; }
    function isPacker() { return role() == 'PACKER'; }
    function isCoordinator() { return role() == 'LOGISTICS_COORDINATOR'; }
    function isFulfillment() { return isPacker() || isCoordinator() || isManager(); }

    match /users/{uid} {
      allow read: if signedIn() && (request.auth.uid == uid || isManager());
      allow write: if false;
    }

    match /allowedUsers/{email} {
      allow read, write: if false;   // Admin SDK only
    }

    match /orders/{orderNo} {
      allow read: if isManager()
        || (isCoordinator() && resource.data.status in [
              'PACKED', 'READY_TO_DISPATCH', 'DISPATCHED', 'DELIVERED'])
        || (isPacker() && resource.data.status in [
              'ALLOCATED', 'PICKING', 'PICKED', 'PACKED',
              'READY_TO_DISPATCH', 'DISPATCHED', 'DELIVERED']);
      allow write: if false;

      match /items/{itemId} {
        allow read: if isManager()
          || (isCoordinator() && get(/databases/$(database)/documents/orders/$(orderNo)).data.status in [
                'PACKED', 'READY_TO_DISPATCH', 'DISPATCHED', 'DELIVERED'])
          || (isPacker() && get(/databases/$(database)/documents/orders/$(orderNo)).data.status in [
                'ALLOCATED', 'PICKING', 'PICKED', 'PACKED',
                'READY_TO_DISPATCH', 'DISPATCHED', 'DELIVERED']);
        allow write: if false;
      }
    }

    match /orderCosts/{orderNo} {
      allow read: if isManager();
      allow write: if false;
    }

    match /pickLists/{pickListNo} {
      allow read: if isManager()
        || (isPacker() && resource.data.assigneeId == request.auth.uid);
      allow write: if false;

      match /items/{itemId} {
        allow read: if isManager()
          || (isPacker()
              && get(/databases/$(database)/documents/pickLists/$(pickListNo)).data.assigneeId == request.auth.uid);
        allow write: if false;
      }
    }

    match /packages/{packageNo} {
      allow read: if isFulfillment();
      allow write: if false;

      match /items/{itemId} {
        allow read: if isFulfillment();
        allow write: if false;
      }
    }

    match /labels/{packageNo} {
      allow read: if isFulfillment();
      allow write: if false;
    }

    match /carriers/{carrierId} {
      allow read: if isManager() || isCoordinator();
      allow write: if false;
    }

    match /fleets/{fleetId} {
      allow read: if isManager() || isCoordinator();
      allow write: if false;
    }

    match /dispatchOrders/{dispatchNo} {
      allow read: if isManager()
        || isCoordinator()
        || (isPacker() && resource.data.status in [
              'HANDED_OVER', 'IN_TRANSIT', 'DELIVERED', 'EXCEPTION']);
      allow write: if false;

      match /packages/{packageNo} {
        allow read: if isManager() || isCoordinator()
          || (isPacker() && get(/databases/$(database)/documents/dispatchOrders/$(dispatchNo)).data.status in [
                'HANDED_OVER', 'IN_TRANSIT', 'DELIVERED', 'EXCEPTION']);
        allow write: if false;
      }

      match /trackingEvents/{eventId} {
        allow read: if isManager() || isCoordinator()
          || (isPacker() && get(/databases/$(database)/documents/dispatchOrders/$(dispatchNo)).data.status in [
                'HANDED_OVER', 'IN_TRANSIT', 'DELIVERED', 'EXCEPTION']);
        allow write: if false;
      }
    }

    match /cargoHandovers/{dispatchNo} {
      allow read: if isManager() || isCoordinator();
      allow write: if false;
    }

    match /activeDispatchByOrder/{orderNo} {
      allow read: if isManager() || isCoordinator();
      allow write: if false;
    }

    match /packageDispatchLocks/{packageNo} {
      allow read, write: if false;
    }

    match /idempotencyKeys/{key} {
      allow read, write: if false;
    }

    match /uniqueKeys/{key} {
      allow read, write: if false;
    }

    match /counters/{name} {
      allow read, write: if false;
    }

    match /auditLogs/{id} {
      allow read: if isManager();
      allow write: if false;
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

> Security rules 是 **document-level**，不是 field-level。所以成本放 `orderCosts`；不要把 driver phone 放在 Packer 可讀的 dispatch 文件（本 blueprint 只 denormalize `carrierName`／`plateNo`）。

### 7.2 `database/storage.rules` 草稿

```js
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /labels/{fileName} {
      allow read: if request.auth != null
        && fileName.matches('.*[.]pdf')
        && request.auth.token.role in [
             'PACKER', 'LOGISTICS_COORDINATOR', 'WAREHOUSE_MANAGER'];
      allow write: if false;   // Functions Admin SDK only
    }
    match /{allPaths=**} {
      allow read, write: if false;
    }
  }
}
```

### 7.3 Rules 測試清單

- Packer 讀自己的 `pickLists` → OK；讀別人的 → deny。
- Packer 讀 `orders` status `PICKED` → OK；讀 `CREATED` → deny。
- Coordinator 讀 `orders` status `PACKED` → OK；讀 `CREATED` → deny。
- Packer 讀 `orderCosts` → deny；Manager → OK。
- 任何 client 寫 `orders`／`packages`／`dispatchOrders` → deny。
- 任何 client 讀 `idempotencyKeys`／`counters`／`allowedUsers` → deny。
- Packer 讀 `cargoHandovers` → deny；Coordinator → OK。
- Storage：Packer 讀 label PDF → OK；未登入 → deny。

---

## 8. 錯誤模型

### 8.1 `HttpsError` 映射

| App code（docs/03） | HTTP 等價 | `HttpsError` code | 備註 |
| --- | --- | --- | --- |
| `VALIDATION_ERROR` | 400 | `invalid-argument` | zod／手動驗證 |
| `UNAUTHORIZED` | 401 | `unauthenticated` | 未登入 |
| `FORBIDDEN` | 403 | `permission-denied` | 角色不符／不是 assignee |
| `NOT_FOUND` | 404 | `not-found` | |
| `INVALID_STATE` | 409 | `failed-precondition` | `details.currentStatus` |
| `VERSION_CONFLICT` | 409 | `aborted` | `details.currentVersion` |
| `IDEMPOTENCY_KEY_REUSED` | 409 | `already-exists` | |
| `INSUFFICIENT_AVAILABLE_STOCK` | 409 | `failed-precondition` | `details.shortages` |
| `PICK_QTY_EXCEEDED` | 409 | `failed-precondition` | `details.itemId` |
| `PACK_QTY_EXCEEDED` | 409 | `failed-precondition` | `details.itemId` |
| `PACKAGE_NOT_LABELED` | 409 | `failed-precondition` | `details.packageNo` |
| `PACKAGE_ALREADY_DISPATCHED` | 409 | `already-exists` | `details.packageNo` |
| `MULTI_ORDER_NOT_SUPPORTED` | 400 | `invalid-argument` | |
| `PARTIAL_DISPATCH_NOT_SUPPORTED` | 400 | `invalid-argument` | |
| `FLEET_CARRIER_MISMATCH` | 400 | `invalid-argument` | |
| `HANDOVER_ALREADY_COMPLETED` | 409 | `already-exists` | |
| `RATE_LIMITED` | 429 | `resource-exhausted` | |
| `INTERNAL_ERROR` | 500 | `internal` | 不要洩漏 stack |

### 8.2 Response 格式

Callable 成功：

```json
{ "data": { "...": "..." } }
```

Callable 錯誤：

```ts
throw new HttpsError('failed-precondition', 'INVALID_STATE', {
  code: 'INVALID_STATE',
  currentStatus: 'PICKED',
  requestId: '...',
});
```

前端：

```ts
const code = (err as FunctionsError).details?.code ?? 'INTERNAL_ERROR';
```

- `requestId` 由 function 產生（或讀 `x-request-id`），寫入 audit／log。
- 不要把 Firestore 內部錯誤直接回傳給 client。

> 本文 pseudo-code 為簡潔起見，`new HttpsError(httpCode, 'APP_CODE', details)` 的第二個參數直接放 app code；實作請統一用一個 helper：
>
> ```ts
> function appError(code: string, details: Record<string, unknown> = {}) {
>   const httpCode = mapToHttpsCode(code);   // 見 §8.1
>   return new HttpsError(httpCode, code, { code, ...details });
> }
> ```
>
> 這樣前端永遠讀 `err.details.code`，不要依賴 `err.message`。

---

## 9. React 前端藍圖

### 9.1 Stack

- React 19 + TypeScript + Vite。
- React Router 7（或 6）。
- TanStack Query（server state／callable mutation）。
- Ant Design 5（沿用 docs/01；若團隊最終決定純 CSS，只換 components 層）。
- CSS Modules + design tokens 覆寫 AntD 主題。
- Firebase Web SDK v9 modular：`firebase/app`、`firebase/auth`、`firebase/firestore`、`firebase/functions`、`firebase/storage`。

### 9.2 路由

```text
/login

/packer/pick-lists                  Packer：我的揀貨清單
/packer/pick-lists/:pickListNo      Packer：揀貨明細／開始／完成
/packer/orders/:orderNo/pack        Packer：建立包裝／加入品項／封箱／標籤

/coordinator/orders                 Coordinator：PACKED 訂單
/coordinator/dispatch-orders        Coordinator：派送單列表
/coordinator/dispatch-orders/new    Coordinator：建立派送單
/coordinator/dispatch-orders/:dispatchNo  Coordinator：分配／交接／明細

/tracking                           所有 F 角色：搜尋 + 時間軸
/tracking/:dispatchNo               所有 F 角色：明細（P1 地圖）

/manager/overview                   Manager：唯讀總覽（可選）
```

### 9.3 AuthProvider

```ts
// 概念
const [user, setUser] = useState<User | null>(null);
const [role, setRole] = useState<Role | null>(null);
const [loading, setLoading] = useState(true);

useEffect(() => onAuthStateChanged(auth, async (u) => {
  setUser(u);
  if (!u) { setRole(null); setLoading(false); return; }
  await syncMyRole();                 // callable
  const token = await u.getIdTokenResult(true);
  setRole(token.claims.role as Role);
  setLoading(false);
}), []);
```

- `ProtectedRoute` 檢查 `role`；不符 → `/403` 或導向自己的首頁。
- 選單／按鈕依 role 隱藏；後端仍是唯一權威。

### 9.4 Firebase 初始化

```ts
// frontend/src/lib/firebase.ts
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import { getStorage, connectStorageEmulator } from 'firebase/storage';

const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
});

export const auth = getAuth(app);
export const db = getFirestore(app);
export const functions = getFunctions(app, 'asia-east1');
export const storage = getStorage(app);

if (import.meta.env.DEV) {
  connectAuthEmulator(auth, 'http://localhost:9099');
  connectFirestoreEmulator(db, 'localhost', 8080);
  connectFunctionsEmulator(functions, 'localhost', 5001);
  connectStorageEmulator(storage, 'localhost', 9199);
}
```

### 9.5 資料層

- **讀取**：TanStack Query + Firestore query；需要即時更新時加 `onSnapshot`。
- **寫入**：`httpsCallable(functions, 'completePickList')` 等；`useMutation`。
- **錯誤**：把 `HttpsError.details.code` 映射成使用者訊息；`VERSION_CONFLICT`／`INVALID_STATE` → 重新 fetch 並提示。
- **分頁**：`limit(20)` + `startAfter(lastDoc)`；不要用 offset。
- **搜尋**：`searchDispatches` callable（精確匹配 dispatchNo／orderNo／trackingNo）；不要做 full-text。
- **表單**：React Hook Form + zod（schema 與 functions 共用 `shared`）。
- **標籤**：`generateLabel` 回 `pdfUrl`；`window.open` 或 iframe 列印；重印按鈕再呼叫一次。
- **地圖**：P1；`@googlemaps/js-api-loader` 載入 Google Maps JS API；只顯示 tracking events 的 location marker；API key 用 `VITE_GOOGLE_MAPS_API_KEY`，限制 referrer。

### 9.6 頁面要點

| 頁面 | 重點 |
| --- | --- |
| Packer pick list | 只查 `assigneeId == uid`；開始／完成；短揀原因必填；完成後引導到 pack |
| Packer pack | 建立多個 package；加入品項；顯示 `packagedQty`／`packedQty`；封箱；標籤列印 |
| Coordinator orders | 只查 `status == PACKED`；選訂單；建立派送 |
| Coordinator dispatch list | 狀態／日期／車隊篩選；cursor 分頁 |
| Dispatch detail | 包裝清單、assign 表單（carrier/fleet/pickupAt）、handover 表單、tracking timeline |
| Tracking | 搜尋、時間軸、P1 地圖；Packer 不顯示 driver phone／customer 敏感資料 |
| Manager overview | 唯讀；可選 |

### 9.7 UI 狀態

- Loading skeleton；Empty state；Error alert。
- `403`：顯示無權限，不要顯示空白頁。
- `409 VERSION_CONFLICT`：提示「資料已被其他人更新」＋重新載入。
- `409 INVALID_STATE`：顯示目前狀態與可執行動作。
- `409 HANDOVER_ALREADY_COMPLETED`：顯示已完成，不要重試。
- `409 INSUFFICIENT_AVAILABLE_STOCK`：顯示缺貨 SKU／數量（E 回傳）。

---

## 10. Seed 資料

### 10.1 方式

- `database/seed/seed.ts` 用 `firebase-admin`；連 emulator：

```bash
export FIRESTORE_EMULATOR_HOST=localhost:8080
export FIREBASE_AUTH_EMULATOR_HOST=localhost:9099
export GCLOUD_PROJECT=wms-dev
npm run seed
```

- 先清空 F 的 collections（或 upsert），確保可重複執行。
- 建立 Auth 測試使用者（email／password），設 custom claims；建 `users`、`allowedUsers`。
- 建 `inventory` 初始資料（E 的 seed 或 F 的 fake）。

### 10.2 最小 Demo 資料

| 資料 | 內容 |
| --- | --- |
| 使用者 | Packer、Coordinator、Manager、Staff 各一（emulator email/password；dev 用 Google 測試帳號） |
| 訂單 A | `ALLOCATED`；1 張 pick list 指派給 Packer；含 2 個 SKU、其中一個多儲位 |
| 訂單 B | `PICKED`；items 有 `pickedQty`；尚無 package |
| 訂單 C | `PACKED`；2 個 package、皆 `LABELED`；可建立派送 |
| 訂單 D | `READY_TO_DISPATCH`；dispatch `ASSIGNED`；可交接 |
| 訂單 E | `DISPATCHED`；有 handover + tracking events（`IN_TRANSIT`） |
| Carriers | 2 個 active carrier |
| Fleets | 3 個 fleet；其中一個屬於 carrier A，一個屬於 carrier B，一個 inactive（測錯誤） |
| Counter | `package-YYYYMMDD`、`dispatch-YYYYMMDD` 初始值 |
| Tracking | 至少 3 個 events，`occurredAt` 不同，測排序 |

### 10.3 Demo 帳號

- Emulator：`packer@wms.local` / `coordinator@wms.local` / `manager@wms.local` / `staff@wms.local`，密碼 `Dev@12345`。
- Dev／Prod：用四個真實 Google 測試帳號；先把它們寫入 `allowedUsers`，登入後 `syncMyRole`。

---

## 11. 測試策略

### 11.1 單元測試（Vitest）

- 狀態機：每個合法／非法轉換。
- 揀貨數量：`picked + short = required`、不可超揀。
- 包裝數量：`packagedQty`／`packedQty` 計算。
- 車隊與承運商關係。
- 錯誤碼映射。
- 純函式放在 `backend/src/core/`，不 import Firebase。

### 11.2 Firestore rules 測試

- `@firebase/rules-unit-testing` + emulator。
- 每個角色 × 每個 collection 的 allow／deny。
- 查詢必須帶符合 rules 的 filter（例如 Packer 的 `assigneeId`）。

### 11.3 Functions 整合測試（emulator）

- 用 `firebase emulators:exec` 啟動 Auth／Firestore／Functions／Storage。
- Callable 的 core service 直接呼叫（thin wrapper）；或透過 `firebase-functions-test`。
- 測試清單見 §12。

### 11.4 E2E（可選）

- Playwright；emulator Auth 用 email/password 或 custom token。
- Happy path：Packer 揀貨 → 打包 → Coordinator 派送 → 交接 → tracking。

### 11.5 CI

```yaml
name: ci
on: [pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 21
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - run: npm run build
      - run: npm test
      - run: npx firebase emulators:exec --only auth,firestore,functions,storage "npm run test:integration"
```

- Deploy job（main／tag）用 service account secret；`firebase deploy --only functions,hosting,firestore:rules,firestore:indexes,storage`。
- 不要在 PR 部署到 prod。

---

## 12. 測試矩陣（對應 docs/04 §9）

| # | 測試 | 預期 |
| --- | --- | --- |
| 1 | 兩個請求同時 `completePickList` | 一個成功；另一個 `INVALID_STATE` 409 |
| 2 | `pickedQty` 超過 `requiredQty` | `PICK_QTY_EXCEEDED` 409，不寫資料 |
| 3 | 短揀有原因 | 成功；order `hasShortage = true` |
| 4 | Packer A 操作 Packer B 的清單 | `FORBIDDEN` 403 |
| 5 | 包裝量超過 `pickedQty` | `PACK_QTY_EXCEEDED` 409 |
| 6 | 空包裝封箱 | `VALIDATION_ERROR` 400 |
| 7 | 重複 `generateLabel` | 同 barcode；`reprintCount++`；不產生第二個有效標籤 |
| 8 | 封箱後加入品項 | `INVALID_STATE` 409 |
| 9 | 所有品項封箱 | order `PACKED` |
| 10 | 同一 package 進兩張派送單 | 一張成功；另一張 `PACKAGE_ALREADY_DISPATCHED` 409 |
| 11 | 同一 Idempotency-Key 建立派送 | 只有一張；response 相同 |
| 12 | 未標籤 package | `PACKAGE_NOT_LABELED` 409 |
| 13 | 跨訂單 package（MVP） | `MULTI_ORDER_NOT_SUPPORTED` 400 |
| 14 | 只選部分 package（MVP） | `PARTIAL_DISPATCH_NOT_SUPPORTED` 400 |
| 15 | 建立後 order | `READY_TO_DISPATCH` |
| 16 | 兩個並行 `confirmHandover` | 一個 200；一個 `HANDOVER_ALREADY_COMPLETED` 409；`cargoHandovers` 只有一筆 |
| 17 | 同 key 重送 handover | 回傳相同 response；庫存只扣一次 |
| 18 | 交接後庫存 | `onHand` 減少、`reserved` 釋放、`stockMovements` 有 `DISPATCH` |
| 19 | 庫存不足 | 409；transaction rollback；dispatch 仍 `ASSIGNED` |
| 20 | 已交接再 assign | `INVALID_STATE` 409 |
| 21 | 舊 version assign | `VERSION_CONFLICT` 409 |
| 22 | fleet 不屬於 carrier | `FLEET_CARRIER_MISMATCH` 400 |
| 23 | Packer 呼叫 handover | `permission-denied` 403 |
| 24 | `CREATED` 直接 handover | `INVALID_STATE` 409 |
| 25 | tracking 時間軸排序／分頁 | `occurredAt` 正確；cursor 正常 |
| 26 | `dispatchNo`／`orderNo`／`trackingNo` 搜尋 | 正確結果；無 full-text |
| 27 | Rules：Packer 讀 `orderCosts` | deny |
| 28 | Rules：Packer 讀別人的 pick list | deny |

---

## 13. 里程碑（建議）

| 里程碑 | 內容 | 目標 |
| --- | --- | --- |
| **M0 基礎** | Firebase project／emulator、schema、rules、indexes、seed、Auth role、InventoryPort fake、pure state machines | 10/31 |
| **M1 讀取** | React auth、role routing、orders／pick lists 查詢、pagination | 11/02 |
| **M2 揀貨** | `startPickList`、`completePickList`、Packer 頁面、測試 | 11/05 |
| **M3 打包標籤** | `createPackage`／`addPackageItems`／`sealPackage`／`generateLabel`、PDF、頁面 | 11/07 |
| **M4 派送** | `createDispatch`、`assignCarrierFleet`、Coordinator 頁面、idempotency／lock 測試 | 11/10 |
| **M5 交接** | `confirmHandover`、inventory 整合、rollback／concurrency 測試 | 11/12 |
| **M6 追蹤** | timeline／search、P1 地圖、Manager read-only | 11/13 |
| **M7 整合** | E2E、demo script、README／Logbook、部署 | 11/15 |

> 日期依 README Phase 3（10/30–11/15）；若老師調整，同步更新。

---

## 14. 風險與待確認

| # | 風險／決策 | 建議 |
| --- | --- | --- |
| 1 | Cloud Functions 需要 Blaze | 已確認 Blaze；設 budget alert；demo 前確認配額 |
| 2 | Google OAuth consent／測試帳號 | 先設 test users；emulator 用 email/password |
| 3 | UI 風格（CSS）未定 | 先用 AntD 5 + CSS Modules；style tokens 後補 |
| 4 | Google Maps billing／API key | P1；key 限制 referrer；沒有 key 時 tracking 只顯示時間軸 |
| 5 | Firestore 無 JOIN／aggregate／full-text | denormalize、counters、精確搜尋；全文檢索 P1 |
| 6 | 500-doc transaction 限制 | MVP 包装／品項數量小；超過時分批或 denormalize |
| 7 | Security rules 非 field-level | 成本放 `orderCosts`；敏感欄位不要放共用文件 |
| 8 | E 的 inventory 實作 | 必須是同一個 functions codebase 的 module；plan/apply 契約 |
| 9 | Offline PDA（SRS 2.3.3） | MVP out of scope；Firestore offline cache 不等於完整離線同步 |
| 10 | `RETURNED`／cancel／void | P1；MVP 不做 |
| 11 | 簽名／照片 | P1；`signaturePath` 先保留欄位 |
| 12 | 訂單編號 vs doc ID | MVP 用 `orderNo` 作 doc ID；若要改 UUID，加 `uniqueKeys` |
| 13 | Tracking 是否列入評分 | 先做 P0 時間軸；地圖 P1 |
| 14 | 成本／個資 | 不在 F 文件放成本；Packer response 不含 driver phone／customer 聯絡 |
| 15 | Create Dispatch 的「delivery details」具體欄位未定 | MVP 先支援 `carrierId`／`fleetId`／`pickupAt`；若要地址再加 `deliveryAddress`，並用 rules 限制讀取 |
| 16 | SRS 2.3.1 要求 RESTful APIs 與外部系統同步 | MVP 用 callable；若評分硬性要求 REST，加一層 `onRequest` HTTPS wrapper（`/api/v1/...`），不要改核心交易 |
| 17 | Auth emulator 提供的是模擬 Google（非真實 OAuth） | 本機用模擬帳號驗流程；dev／prod 先在 Console 啟用 Google provider 再驗真實帳號 |

---

## 15. 與 docs/04 的差異摘要（給 reviewer）

| 項目 | docs/04（PostgreSQL） | 本文件（Firebase） |
| --- | --- | --- |
| 後端 | NestJS modular monolith | Cloud Functions v2 callable |
| 資料庫 | PostgreSQL 17 + Prisma | Firestore Native |
| 認證 | JWT access/refresh + Passport | Firebase Auth Google + custom claims |
| 唯一性 | UNIQUE／partial unique index | deterministic doc ID + lock docs |
| 併發 | `SELECT ... FOR UPDATE` + version | Firestore transaction + version |
| 冪等 | `idempotency_keys` table | `idempotencyKeys/{key}` doc |
| API | REST `/api/v1` + Swagger | callable functions + Firestore reads |
| 前端 | React + AntD + TanStack Query | 相同；API 層改 Firebase SDK |
| 測試 | Jest + Supertest + real PostgreSQL | Vitest + Emulator Suite + rules tests |
| 部署 | Docker Compose／NestJS | Firebase Hosting／Functions |
| 交易限制 | 跨表 transaction | 500 docs；read before write |

**不變**：六個用例、狀態機、RBAC 矩陣、錯誤碼、P0／P1 範圍、驗收條件。

---

## 16. 附錄

### 16.1 術語映射

| 新資料圖表 | 本文件 |
| --- | --- |
| Pack List | `pickLists` |
| Cargo | `packages`／`dispatchOrders/{dispatchNo}/packages` |
| Customer | `orders.customerName`（MVP 不建 customer collection） |
| Carrier | `carriers` |
| Fleet（class diagram 未畫） | `fleets` |
| Label（class diagram 未畫） | `labels` |
| TrackingEvent（class diagram 未畫） | `dispatchOrders/{dispatchNo}/trackingEvents` |

### 16.2 範例文件

```json
// orders/ORD-20261030-0001
{
  "orderNo": "ORD-20261030-0001",
  "status": "ALLOCATED",
  "customerName": "Customer A",
  "warehouseId": "WH-01",
  "hasShortage": false,
  "version": 1,
  "createdAt": "2026-10-30T01:00:00Z",
  "updatedAt": "2026-10-30T01:00:00Z"
}
```

```json
// packages/PKG-20261030-0001
{
  "packageNo": "PKG-20261030-0001",
  "orderNo": "ORD-20261030-0003",
  "status": "LABELED",
  "note": "Fragile",
  "weightKg": 2.4,
  "lengthCm": 30,
  "widthCm": 20,
  "heightCm": 15,
  "sealedAt": "2026-10-30T03:00:00Z",
  "version": 3,
  "createdAt": "2026-10-30T02:50:00Z",
  "updatedAt": "2026-10-30T03:05:00Z"
}
```

```json
// dispatchOrders/DSP-20261030-0001
{
  "dispatchNo": "DSP-20261030-0001",
  "orderNo": "ORD-20261030-0004",
  "status": "ASSIGNED",
  "carrierId": "CAR-01",
  "carrierName": "Carrier A",
  "fleetId": "FLT-01",
  "plateNo": "ABC-1234",
  "pickupAt": "2026-10-30T06:00:00Z",
  "trackingNo": "TRK-0001",
  "handedOverAt": null,
  "version": 2,
  "createdAt": "2026-10-30T04:00:00Z",
  "updatedAt": "2026-10-30T05:00:00Z"
}
```

### 16.3 Demo 腳本（10/30 後）

1. Packer 登入 → 我的揀貨清單 → 開始 → 完成（含一個短揀）→ 訂單 `PICKED`、`hasShortage = true`。
2. 建立兩個 package → 加入品項 → 封箱 → 產生標籤 → 列印 PDF。
3. Coordinator 登入 → 看到 `PACKED` 訂單 → 建立派送單（帶 Idempotency-Key）→ 分配 carrier／fleet／pickup time。
4. 確認交接（勾選 packages、輸入 receiver、可選 discrepancy note）→ 成功；庫存扣減；訂單 `DISPATCHED`。
5. Tracking → 搜尋 dispatchNo／orderNo／trackingNo → 時間軸（seed 的 `IN_TRANSIT` 事件）；P1 地圖。
6. 重新整理／重送請求 → 不產生重複資料。

### 16.4 實作 checklist（F）

- [ ] Firebase project／emulator 可用；Blaze + budget alert。
- [ ] `database/firestore.rules`／`database/storage.rules`／`database/firestore.indexes.json` 已部署到 dev。
- [ ] `shared` 的 enums／types／zod schema。
- [ ] `backend/src/core/` 狀態機與 validator + 單元測試。
- [ ] `backend/src/inventory/` 契約（E）與 fake（F 測試）。
- [ ] `startPickList`／`completePickList`。
- [ ] `createPackage`／`addPackageItems`／`sealPackage`／`generateLabel`。
- [ ] `createDispatch`／`assignCarrierFleet`。
- [ ] `confirmHandover` + inventory 整合。
- [ ] `searchDispatches`／tracking timeline。
- [ ] React pages + role routing + error handling。
- [ ] Seed + emulator integration tests + rules tests。
- [ ] E2E happy path + 併發／冪等測試。
- [ ] README／docs/01／docs/02／docs/03／docs/04 更新。
- [ ] Logbook：決策、風險、測試結果。
