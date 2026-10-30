# 07 — F 模組實作狀態（2026-10-30）

> 這份文件說明 repo 內已有哪些程式、哪些還是 scaffold、下一個 milestone 要做什麼。  
> 實作依據：[`05-f-firebase-blueprint.md`](./05-f-firebase-blueprint.md)。  
> 文件狀態：M0 骨架完成；M1–M7 功能待接。

---

## 1. 已完成的 M0

| 區域 | 檔案 | 狀態 |
| --- | --- | --- |
| Shared enums／status／error codes | `packages/shared/src/` | ✅ |
| zod request schemas | `packages/shared/src/schemas.ts` | ✅ |
| 狀態機（order／pick list／package／dispatch） | `functions/src/core/*-state.ts` | ✅ |
| 數量／車隊／discrepancy validators | `functions/src/core/validators.ts` | ✅ |
| 單元測試 | `functions/src/core/*.spec.ts` | ✅（23 tests） |
| InventoryPort 契約 | `functions/src/inventory/inventory.port.ts` | ✅ |
| Firestore inventory 參考實作 | `functions/src/inventory/firestore-inventory.ts` | ✅（E 可替換） |
| Firestore rules | `firestore.rules` | ✅ |
| Firestore indexes | `firestore.indexes.json` | ✅ |
| Storage rules | `storage.rules` | ✅ |
| Callable 骨架 | `functions/src/modules/**` | ✅ 大部分 |
| React shell／登入／role routing | `web/src/` | ✅ |
| Packer pick list 列表＋開始揀貨 | `web/src/features/fulfillment/PickListPage.tsx` | ✅ |
| Coordinator PACKED 訂單列表 | `web/src/features/orders/CoordinatorOrdersPage.tsx` | ✅ |
| Tracking 精確搜尋 | `web/src/features/tracking/TrackingPage.tsx` | ✅ |
| 中英資料檢視 | `web/src/features/admin/DataInspectorPage.tsx` | ✅ Manager `/admin/data`（Firestore collections） |
| Seed | `seed/seed.ts` | ✅（emulator） |
| CI／deploy／PR／issue templates | `.github/` | ✅ |
| Rules tests | `tests/rules/` | ✅ 7 tests passed（emulator） |
| End-to-end smoke | `tests/integration/smoke.ts` | ✅ 揀貨→打包→標籤→派送→交接→查詢 |
| Full CI sequence | `emulators:exec` | ✅ rules 7/7 → seed → smoke passed |

### Callable 實作程度

| Callable | 狀態 | 備註 |
| --- | --- | --- |
| `syncMyRole` | ✅ | Google 登入後設 custom claim |
| `startPickList` | ✅ | transaction + version + audit |
| `completePickList` | ✅ | 短揀、數量驗證、order items 彙總 |
| `createPackage` | ✅ | counter 產生 packageNo |
| `addPackageItems` | ✅ | `packagedQty` 防 over-pack |
| `sealPackage` | ✅ | `packedQty`、order PACKED 判斷 |
| `generateLabel` | 🟡 | metadata／barcode／reprint；**PDF 產生與 Storage 上傳仍是 TODO** |
| `createDispatch` | ✅ | idempotency、package locks、active dispatch lock |
| `assignCarrierFleet` | ✅ | version + fleet/carrier 驗證 |
| `confirmHandover` | ✅ | transaction + inventory plan/apply + exactly once |
| `searchDispatches` | ✅ | 精確搜尋；Packer 欄位最小化 |
| `addTrackingEvent` | 🟡 | P1；基本狀態轉換已寫 |

> ✅ = 程式已寫，仍需要用 emulator 做整合測試。  
> 🟡 = scaffold／部分實作，見 §3 TODO。

---

## 2. 本機啟動

```bash
npm ci
npm run emulators        # terminal 1
npm run seed             # terminal 2
npm run dev:web          # terminal 3 -> http://localhost:5173
```

測試帳號（seed）：

| 角色 | Email | Password |
| --- | --- | --- |
| Packer | `packer@wms.local` | `Dev@12345` |
| Coordinator | `coordinator@wms.local` | `Dev@12345` |
| Manager | `manager@wms.local` | `Dev@12345` |
| Staff | `staff@wms.local` | `Dev@12345` |

Demo 資料：

- `ORD-20261030-0001`：ALLOCATED，Packer 可開始揀貨。
- `ORD-20261030-0003`：PACKED，2 個 LABELED package，可建立派送。
- `ORD-20261030-0004`：READY_TO_DISPATCH，`DSP-20261030-0001` ASSIGNED，可交接。
- `ORD-20261030-0005`：DISPATCHED／IN_TRANSIT，`TRK-0002` 可查詢。
- 庫存：`SKU-001` 100/20、`SKU-002` 50/10、`SKU-003` 30/5（onHand／reserved）。

常用指令：

```bash
npm run typecheck
npm test
npm run build
npm run test:rules       # 需 emulator
npm run test:smoke       # 需 emulator + seed
```

---

## 3. 尚未完成（TODO）

### 3.1 功能

- [ ] **標籤 PDF**：`generateLabel` 目前只寫 metadata，`pdfUrl` 回 `null`。要加 `pdfkit`／`bwip-js`，上傳 Storage，更新 `labels.pdfPath`。前端目前提供瀏覽器列印版（非正式 PDF）。
- [x] **Packer 揀貨完成頁**：`PickListPage` 已接完成表單（逐行 picked／short＋原因）。
- [x] **Pack 頁**：`PackPage` 已接建立 package／加入品項／封箱／產生標籤（瀏覽器列印）。
- [x] **Coordinator 建立派送 wizard**：`DispatchCreatePage` 已接 LABELED packages、carrier／fleet／pickupAt、Idempotency-Key。
- [x] **Dispatch detail／assign／handover UI**：`DispatchDetailPage` 已接分配與交接。
- [x] **Tracking 詳情／時間軸**：`TrackingPage` 已加詳情 drawer 與 timeline。**Google Maps（P1）未接。**
- [x] **Manager overview 真實統計**：已接 Firestore count（待派送／進行中／今日交接）。
- [ ] **E2E**：已有 API-level smoke（`tests/integration/smoke.ts`）；Playwright 瀏覽器 E2E 未建立。
- [ ] **Google Maps**：P1；需要 API key。

### 3.2 整合／E 的介面

- [ ] E 的正式 inventory 模組：目前 `FirestoreInventoryPort` 是參考實作（`inventory/{skuId}`、`stockMovements`）；E 可替換，但**必須維持 `planConsume`／`applyConsume` 契約**。
- [ ] Reservation 明細：`assertReservation` 目前 no-op；若 E 有 `reservations` collection，請補驗證。
- [ ] 短揀原因枚舉：shared 已有 `SHORTAGE_REASONS`；前端表單要接。

### 3.3 部署／G

- [ ] Firebase 真專案（`wms-dev`／`wms-prod`）與 Blaze。
- [ ] Google OAuth consent／test users／authorized domains。
- [ ] `.firebaserc` 真實 project ID；service account；GitHub secret。
- [ ] 首次 `firebase deploy --only firestore:rules,firestore:indexes,storage`。
- [ ] `deploy.yml` 首次手動跑 dev。
- [ ] Branch protection／CODEOWNERS 真實帳號。

---

## 4. 建議下一步（按順序）

1. **G**：完成 `docs/06-g-setup-checklist.md` 的 GitHub／Firebase 設定；跑 `npm ci`、`npm test`、`npm run build`、emulator + seed。
2. **F**：用 emulator 驗證 `startPickList` → `completePickList`（含短揀）→ `createPackage` → `addPackageItems` → `sealPackage` → `generateLabel` → `createDispatch` → `assignCarrierFleet` → `confirmHandover`。
3. **E**：確認 inventory 資料模型與 `planConsume/applyConsume`；把 `FirestoreInventoryPort` 換成正式實作（或補 reservation 驗證）。
4. **F**：補 PickList 完成頁、Pack 頁、Dispatch wizard／detail、Tracking timeline。
5. **G**：把 integration tests（emulator）接進 CI；部署 dev；Google 登入驗收。
6. 最後才做 Maps、Manager 統計、E2E、美化。

---

## 5. 檔案地圖（F）

```text
packages/shared/
  src/roles.ts            角色 enum
  src/statuses.ts         狀態機 + transitions
  src/errors.ts           app error codes → HttpsError
  src/schemas.ts          zod input schemas
  src/types.ts            Firestore document types

functions/src/
  core/                   pure state machines / validators / tests
  inventory/              InventoryPort + Firestore reference + fake
  modules/auth/           syncMyRole
  modules/fulfillment/    pick list + package/label callables
  modules/dispatch/       dispatch/assign/handover/search/tracking callables
  shared/                 firestore, roles, appError, idempotency, audit

web/src/
  app/                    router/providers
  features/auth/          Google/email login, role guard
  features/fulfillment/   pick list page, pack placeholder
  features/orders/        coordinator orders, manager overview
  features/dispatch/      dispatch list/create/detail placeholders
  features/tracking/      tracking search

firestore.rules / firestore.indexes.json / storage.rules
seed/seed.ts
tests/rules/
.github/workflows/
```

---

## 6. 已知風險

- **Functions 部署與 monorepo**：functions 用 tsup 把 `packages/shared` 與 zod bundle 進 `lib/`；不要讓 runtime 依賴 workspace symlink。若 deploy 出現 `Cannot find module`，先檢查 `functions/lib/index.js` 是否包含 shared 程式。
- **Firestore rules 查詢限制**：前端 query 必須帶符合 rules 的 filter（Packer 的 `assigneeId == uid`；order status 限制），否則整個 query 會被拒。
- **Transaction read-before-write**：`inventoryPort.planConsume` 必須只讀，`applyConsume` 必須只寫；F 的所有 read 要在 write 之前。
- **500-doc transaction limit**：目前 demo 資料很小；若包裝／品項變多，要分批或改資料模型。
- **成本欄位**：Packer 可讀 `orders`；成本只能放 `orderCosts`（Manager only）。
- **Offline PDA**：SRS 2.3.3 不在 MVP；Firestore offline cache 不等於完整離線同步。
- **標籤 PDF**：目前 placeholder；Demo 前必須補，否則 `generateLabel` 只回 metadata。
