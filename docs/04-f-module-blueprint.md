# 04 — F 模組藍圖：訂單、揀貨、打包、派送、配送查詢

> **2026-12-03 分工對照（9 人）**：A = Liu Ya Tao（Team Leader + F.2）、B = Yim Pak Him（需求）、C = Liu Yizhen（架構）、D = LO Hong Chun（資料）、E = Chang Ruining（登入／庫存）、F = Chen Heung Keun（F.1 後端／訂單／追蹤）、G = Lai Ching Lam（GitHub／CI／部署）、H = Liu Yueyuan（測試用例）、I = Chan Yat Fung（Bug／回歸）。本文件原有的 E／F／G 是舊模組標籤；完整分配與邊界見 [`14-contribution-plan.md`](./14-contribution-plan.md)。

> ⚠️ **歷史文件（2026-10-24）**：本文件的 REST 端點與 URL 已被 2026-10-30 的 Firebase Callable 方案取代。領域模型、狀態機、角色權限與交易規則仍具參考價值；現行實作見 [`05-f-firebase-blueprint.md`](./05-f-firebase-blueprint.md) 與 [`07-f-implementation-status.md`](./07-f-implementation-status.md)。

| 項目 | 內容 |
| --- | --- |
| 階段 | Phase 1 — 需求奠基（實作基線） |
| 負責人 | F |
| 協作對象 | E（登入／庫存）、G（整合／CI） |
| 涵蓋用例 | Packer：Execute Pick List、Pack & Label Orders；Logistics Coordinator：Create Dispatch Orders、Assign Carrier & Fleet、Confirm Cargo Handover；配送查詢 |
| 最後更新 | 2026-10-24 |

> 本文件把來源需求中的「用例名稱」展開成**可驗收的規則、狀態機、資料模型與 API**。標記「待確認」的項目請在 Phase 1 結束前由全隊拍板；未拍板前先採用「建議預設」。
>
> **2026-10-30 更新**：團隊已決定改用 **React + Firebase（Auth／Firestore／Cloud Functions／Blaze）**。本文件 §5–§8 的 PostgreSQL／Prisma／NestJS 實作細節已被 [`05-f-firebase-blueprint.md`](./05-f-firebase-blueprint.md) 取代；§1–§4 的範圍、角色權限、六個用例、狀態機與驗收條件仍然有效。

---

## 1. 範圍與邊界

### 1.1 F 負責

- 訂單查詢與訂單狀態（不負責建立訂單；MVP 由 seed／匯入提供）。
- 揀貨清單：Packer 查看、開始、完成；MVP 由 seed 預先建立，P1 由 Manager 從 `ALLOCATED` 訂單產生。
- 打包與標籤：建立包裝、加入品項、封箱、產生／重印標籤。
- 派送單：建立、查詢、分配承運商與車隊、確認貨物交接。
- 配送查詢：依派送單／訂單／追蹤編號查詢狀態時間軸。
- 上述模組的 RBAC、交易、冪等、稽核與測試。

### 1.2 不負責（由 E 或後續階段處理）

- 登入、JWT、使用者與角色管理（E）。
- 庫存餘額、保留、扣減、盤點、調整（E）。
- 入庫、上架（E）。
- 真實承運商 API、GPS、電子簽章硬體（Phase 4 展望）。
- 營運分析報表（可選 stretch）。

### 1.3 MVP 簡化決策

| 項目 | MVP 決策 | 理由 |
| --- | --- | --- |
| 倉庫數 | 單一倉庫 | 降低維度與權限複雜度 |
| 派送單與訂單 | **一張派送單對應一張訂單**，可含多個包裝 | 狀態機與交易較簡單；多訂單合併留 P1 |
| 訂單來源 | Seed／匯入；F 只讀取與推進狀態 | 來源需求沒有「建立訂單」用例 |
| 承運商／車隊 | Seed master data＋唯讀 API | 先讓分配流程可 Demo；CRUD 留 P1 |
| 配送追蹤 | 手動／模擬事件；不串真實 API | 課程環境沒有承運商帳號 |
| 標籤 | 伺服器產生 PDF（A6）＋Code128／QR | 可用瀏覽器列印，不需硬體 |
| 部分揀貨 | 允許 short pick，需填原因；訂單標記 `hasShortage` | 真實倉庫常見；避免整單卡死 |
| 庫存扣減時點 | **交接確認時**扣減；揀貨只保留 | 貨物離開倉庫才減少 on-hand；與 E 的契約見 §6 |

---

## 2. 角色與權限矩陣

| 動作 | Packer | Logistics Coordinator | Warehouse Manager | Warehouse Staff |
| --- | --- | --- | --- | --- |
| 查看自己被分配的揀貨清單 | ✅ | — | 👁️ | — |
| 開始／完成揀貨 | ✅ | — | — | — |
| 建立包裝、加入品項、封箱 | ✅ | — | — | — |
| 產生／重印標籤 | ✅ | — | 👁️ | — |
| 查看待打包／可派送訂單 | 👁️（相關） | ✅ | 👁️ | — |
| 建立派送單 | — | ✅ | — | — |
| 分配承運商／車隊 | — | ✅ | — | — |
| 確認貨物交接 | — | ✅ | — | — |
| 配送查詢 | 👁️ | ✅ | 👁️ | — |
| 承運商／車隊 master data | — | 👁️ | ✅（P1 CRUD） | — |

- ✅ = 可執行；👁️ = 唯讀；— = 無權。
- 後端以 `@Roles` 強制；前端只負責隱藏按鈕。
- Manager 的 override（例如強制取消）Phase 1 不做，避免破壞狀態機。

---

## 3. 用例與驗收條件

### UC-F1 執行揀貨清單（Execute Pick List）

**Actor**：Packer
**Preconditions**：訂單已 `ALLOCATED`；庫存已保留；揀貨清單已分配給該 Packer。
**Trigger**：Packer 開啟「我的揀貨清單」。

**Main flow**

1. Packer 看到清單：訂單編號、品項、SKU、儲位、需求數量。
2. 按下「開始揀貨」→ 清單 `ASSIGNED → IN_PROGRESS`，訂單 `ALLOCATED → PICKING`。
3. 逐行輸入／掃描實際揀貨數量（可先儲存草稿）。
4. 按下「完成揀貨」→ 驗證每行 `pickedQty + shortQty = requiredQty`。
5. 清單 `IN_PROGRESS → COMPLETED`；訂單 `PICKING → PICKED`；若有短揀，訂單 `hasShortage = true`。
6. 系統寫入稽核與 `pick_list_items` 實際數量。

**Business rules**

- 只有被分配的 Packer 可以操作；Manager 只能唯讀。
- `pickedQty` 不可超過 `requiredQty`；`shortQty` 不可為負。
- 短揀必須提供 `shortageReason`（枚舉＋備註），否則 400。
- 完成時所有行都必須有結果，不能有「未處理」的行。
- 揀貨完成**不扣 on-hand**；只更新保留狀態／實際揀貨量，實際扣減在交接。
- 若同一 SKU 分布在多個儲位，允許拆成多行；完成時彙總檢查。
- 重複按下完成（狀態已是 `COMPLETED`）→ `409 INVALID_STATE`；若使用冪等鍵則回傳第一次結果。

**Acceptance criteria**

- [ ] 兩個請求同時完成同一張揀貨單 → 只有一個成功，另一個 409。
- [ ] 揀貨量超過需求 → 409 `PICK_QTY_EXCEEDED`，不寫入任何資料。
- [ ] 短揀有原因 → 成功，訂單 `hasShortage = true`。
- [ ] Packer A 不能操作 Packer B 的清單 → 403。
- [ ] 完成後可在訂單詳情看到 `PICKED` 與實際數量。

---

### UC-F2 打包與標籤訂單（Pack & Label Orders）

**Actor**：Packer
**Preconditions**：訂單 `PICKED`；有已揀貨品項。
**Trigger**：Packer 在訂單詳情按下「建立包裝」。

**Main flow**

1. 建立包裝（`OPEN`），系統產生 `packageNo`。
2. 將已揀品項加入包裝，輸入數量（可分批、多個包裝）。
3. 按下「封箱」→ 驗證包裝至少有一個品項，且各品項累計包裝量 ≤ 已揀量；狀態 `OPEN → PACKED`。
4. 按下「產生標籤」→ 產生唯一 barcode（Code128）＋QR，PDF A6；狀態 `PACKED → LABELED`。
5. 列印；必要時重印（同一個 barcode，`reprintCount++`）。
6. 當訂單所有已揀品項都被包裝，訂單 `PICKED → PACKED`。

**Business rules**

- 一個訂單可有多個包裝；`packageNo` 全域唯一。
- 同一 `order_item` 在所有包裝中的數量總和 ≤ `pickedQty`。
- 封箱後不可再加入／移除品項；要修改只能作廢重建（P1）。
- 標籤只能對 `PACKED` 的包裝產生；重印不改變 barcode。
- 標籤內容：`packageNo`、`orderNo`、`dispatchNo`（若已有）、barcode、QR、目的地（去識別化）、件數。
- 已交接的包裝仍允許重印（客戶可能遺失），但記錄 `printedAt`／`reprintCount`；不可變更 barcode。
- 包裝建立與封箱需寫稽核。

**Acceptance criteria**

- [ ] 包裝數量超過已揀量 → 409 `PACK_QTY_EXCEEDED`。
- [ ] 空包裝封箱 → 400。
- [ ] 重複呼叫產生標籤 → 回傳同一 barcode，不產生第二個有效標籤。
- [ ] 封箱後加入品項 → 409。
- [ ] 所有品項包裝完成 → 訂單變 `PACKED`。

---

### UC-F3 建立派送訂單（Create Dispatch Orders）

**Actor**：Logistics Coordinator
**Preconditions**：訂單 `PACKED`；包裝皆 `LABELED`；包裝未屬於其他有效派送單。
**Trigger**：Coordinator 選擇訂單／包裝，按下「建立派送單」。

**Main flow**

1. 選擇一個訂單及其已標籤包裝（MVP：一張派送單一張訂單）。
2. 可選填承運商／車隊（也可稍後分配）。
3. 系統產生 `dispatchNo`（例如 `DSP-YYYYMMDD-XXXX`）。
4. 建立派送單 `CREATED`；建立 `dispatch_packages` 關聯。
5. 訂單 `PACKED → READY_TO_DISPATCH`。
6. 若第 2 步有選承運商／車隊，同交易內完成分配，狀態 `ASSIGNED`。

**Business rules**

- 至少一個包裝；所有包裝必須 `LABELED` 且屬於同一訂單（MVP）。
- **MVP 必須包含該訂單全部已標籤包裝**；部分包裝派送留 P1，避免訂單狀態與實際出貨不一致。
- 一個包裝同時只能在一張有效派送單中（partial unique index）。
- `Idempotency-Key` 必填；同 key 同 body 回傳同一張派送單。
- 承運商／車隊若提供，必須存在、啟用，且 fleet 屬於 carrier。
- 建立成功後不可再更改 packages（取消重建是 P1）。
- 訂單已 `READY_TO_DISPATCH` 或之後 → 409。

**Acceptance criteria**

- [ ] 同一包裝被兩張派送單選取 → 只有一張成功，另一張 409 `PACKAGE_ALREADY_DISPATCHED`。
- [ ] 同一個 Idempotency-Key 重送 → 只有一張派送單，response 相同。
- [ ] 未標籤包裝 → 409 `PACKAGE_NOT_LABELED`。
- [ ] 跨訂單包裝（MVP）→ 400 `MULTI_ORDER_NOT_SUPPORTED`。
- [ ] 只選部分包裝（MVP）→ 400 `PARTIAL_DISPATCH_NOT_SUPPORTED`。
- [ ] 建立後訂單狀態為 `READY_TO_DISPATCH`。

---

### UC-F4 分配承運商與車隊（Assign Carrier & Fleet）

**Actor**：Logistics Coordinator
**Preconditions**：派送單 `CREATED` 或 `ASSIGNED`；尚未交接。
**Trigger**：Coordinator 在派送單詳情按下「分配」。

**Main flow**

1. 選擇承運商 → 查詢其可用車隊（plate、driver、capacity）。
2. 選擇車隊；系統驗證 `fleet.carrierId === carrierId` 且兩者 active。
3. 更新派送單：`carrierId`、`fleetId`、`status = ASSIGNED`、`version++`。
4. 寫稽核（before／after）。

**Business rules**

- 交接前可重新分配；每次帶 `version`，衝突回 409。
- 交接後不可再改（`409 INVALID_STATE`）。
- 車隊不屬於承運商 → 400 `FLEET_CARRIER_MISMATCH`。
- 停用承運商／車隊不可分配。
- MVP 不做車輛容量／時間排程檢查；P1 可加。
- 同一車隊同時多張派送單：MVP 允許，僅記錄；P1 再加排程衝突檢查。

**Acceptance criteria**

- [ ] 分配成功後狀態 `ASSIGNED`，response 的 `version` 增加。
- [ ] 用舊 `version` 再分配 → 409 `VERSION_CONFLICT`。
- [ ] 已交接再分配 → 409 `INVALID_STATE`。
- [ ] fleet 屬於別家 carrier → 400。
- [ ] 非 Coordinator → 403。

---

### UC-F5 確認貨物交接（Confirm Cargo Handover）

**Actor**：Logistics Coordinator
**Preconditions**：派送單 `ASSIGNED`；所有包裝 `LABELED`；Coordinator 已核對實物。
**Trigger**：Coordinator 按下「確認交接」。

**Main flow**

1. 系統顯示派送單、承運商、車隊、包裝清單與件數。
2. Coordinator 掃描／勾選每個包裝條碼（MVP 可手動勾選）。
3. 輸入收貨人姓名、備註（可選）、簽名／照片（P1）。
4. 按下確認。
5. **單一交易**內：
   - 鎖定派送單（`FOR UPDATE`），驗證狀態／version／所有包裝。
   - 寫入 `cargo_handovers`（唯一）。
   - 派送單 → `HANDED_OVER`，`handedOverAt = now()`，`version++`。
   - 呼叫 E 的 `InventoryPort.consumeForDispatch(tx, ...)`：扣減 on-hand、消耗保留、寫 `stock_movements`。
   - 訂單 → `DISPATCHED`。
   - 寫稽核。
6. 回傳交接結果；前端顯示交接單／列印。

**Business rules**

- **Exactly once**：同一派送單只能有一筆交接；重複非冪等請求 → 409 `HANDOVER_ALREADY_COMPLETED`。
- 同一個 `Idempotency-Key` 重送 → 回傳第一次結果（200），不重複扣庫存。
- 必須在 `ASSIGNED` 狀態；`CREATED` 未分配 → 409。
- 所有包裝必須屬於此派送單、狀態 `LABELED`、且尚未交接。
- `version` 必須符合；否則 409。
- 庫存不足 → 整個交易 rollback，409 `INSUFFICIENT_AVAILABLE_STOCK`；不得留下半套資料。
- 交易內不得呼叫外部 HTTP（列印、通知、承運商 API 都放交易後）。
- 交接紀錄不可修改；若要更正，走 P1 的 reversal／audit 流程。

**Acceptance criteria**

- [ ] 兩個並行交接請求 → 一個 200、一個 409；`cargo_handovers` 只有一列。
- [ ] 同 key 重送 → 回傳相同 response，庫存只扣一次。
- [ ] 交接後庫存 `on_hand` 減少、`reserved` 釋放、`stock_movements` 有 `DISPATCH` 紀錄。
- [ ] 派送單 `HANDED_OVER`、訂單 `DISPATCHED`。
- [ ] 交易中任何一步失敗 → 全部 rollback（用測試注入錯誤驗證）。
- [ ] Packer 呼叫交接 → 403。
- [ ] 未分配車隊 → 409 `INVALID_STATE`。

---

### UC-F6 配送查詢（Delivery Tracking）

**Actor**：Coordinator／Manager／Packer（唯讀）
**Preconditions**：派送單存在。
**Trigger**：輸入派送單號、訂單號或追蹤編號。

**Main flow**

1. 搜尋符合的派送單（分頁）。
2. 進入詳情：承運商、車隊、包裝、交接時間、追蹤編號、狀態時間軸。
3. 時間軸依 `occurredAt` 排序，顯示狀態、地點、說明、來源。

**Business rules**

- 唯讀；不得從查詢頁修改狀態。
- 追蹤事件 append-only；更正以新增事件處理。
- MVP 事件由 seed／手動 API 模擬；P1 可接承運商 webhook／polling。
- 狀態由事件推導或同步更新派送單：`HANDED_OVER → IN_TRANSIT → DELIVERED`；異常 → `EXCEPTION`。
- 查詢結果不得洩漏其他客戶訂單（依角色／倉庫過濾）。
- 回傳欄位依角色最小化；Packer 不需要 `driver_phone`、客戶聯絡資訊等敏感欄位。
- 日期以 `Asia/Taipei` 顯示，DB 存 UTC。

**Acceptance criteria**

- [ ] 可用 `dispatchNo`、`orderNo`、`trackingNo` 搜尋。
- [ ] 時間軸排序正確、分頁正常。
- [ ] 無權角色 → 403；不存在的單號 → 404（或空列表，依端點定義）。
- [ ] `EXCEPTION` 事件不改變歷史事件。

---

## 4. 狀態機

### 4.1 訂單 `OrderStatus`

```text
CREATED ──allocate──▶ ALLOCATED ──start pick──▶ PICKING ──complete pick──▶ PICKED
   │                       │                                                  │
   │                       │                                                  │ pack all
   ▼                       ▼                                                  ▼
CANCELLED              CANCELLED                                           PACKED
                                                                              │
                                                                     create dispatch
                                                                              ▼
                                                                     READY_TO_DISPATCH
                                                                              │ handover
                                                                              ▼
                                                                         DISPATCHED
                                                                              │ delivered
                                                                              ▼
                                                                          DELIVERED
```

- 取消：`CREATED`、`ALLOCATED` 可取消；`PICKING` 之後需走盤點／回庫（P1）。
- 派送單取消：`READY_TO_DISPATCH → PACKED`（P1）。
- `hasShortage = true` 不改變狀態，但會阻擋「假設全數包裝」的檢查；Coordinator 可見短揀資訊。

### 4.2 揀貨清單 `PickListStatus`

```text
ASSIGNED ──start──▶ IN_PROGRESS ──complete──▶ COMPLETED
   │                     │
   └──────cancel─────────┴──────────────▶ CANCELLED
```

### 4.3 包裝 `PackageStatus`

```text
OPEN ──seal──▶ PACKED ──label──▶ LABELED
  │               │
  └──void (P1)────┴──▶ VOID
```

### 4.4 派送單 `DispatchStatus`

狀態：`CREATED`、`ASSIGNED`、`HANDED_OVER`、`IN_TRANSIT`、`DELIVERED`、`EXCEPTION`、`CANCELLED`；`RETURNED` 為 P1。

```text
CREATED ──assign──▶ ASSIGNED ──handover──▶ HANDED_OVER ──pickup event──▶ IN_TRANSIT
   │                    │                                                    │
   │                    │                                          ┌─────────┴─────────┐
   ▼                    ▼                                          ▼                   ▼
CANCELLED           CANCELLED                                  DELIVERED            EXCEPTION
                                                                                      │
                                                                        ┌─────────────┼─────────────┐
                                                                        ▼             ▼             ▼
                                                                    IN_TRANSIT    DELIVERED      RETURNED(P1)
```

### 4.5 允許轉換表

| From | Action | To | Guard |
| --- | --- | --- | --- |
| `ORDER.CREATED` | `ALLOCATE` | `ALLOCATED` | 庫存保留成功 |
| `ORDER.ALLOCATED` | `START_PICK` | `PICKING` | 揀貨單存在 |
| `ORDER.PICKING` | `COMPLETE_PICK` | `PICKED` | 所有行已處理 |
| `ORDER.PICKED` | `PACK_ALL` | `PACKED` | 所有已揀量已包裝 |
| `ORDER.PACKED` | `CREATE_DISPATCH` | `READY_TO_DISPATCH` | 包裝已標籤 |
| `ORDER.READY_TO_DISPATCH` | `HANDOVER` | `DISPATCHED` | 交接成功 |
| `ORDER.DISPATCHED` | `DELIVERED` | `DELIVERED` | 追蹤事件 `DELIVERED` |
| `ORDER.CREATED/ALLOCATED` | `CANCEL` | `CANCELLED` | 尚未開始揀貨（P1） |
| `PICK.ASSIGNED` | `START` | `IN_PROGRESS` | 操作者是 assignee |
| `PICK.IN_PROGRESS` | `COMPLETE` | `COMPLETED` | 所有行有結果 |
| `PICK.ASSIGNED/IN_PROGRESS` | `CANCEL` | `CANCELLED` | 尚未完成（P1） |
| `PACKAGE.OPEN` | `SEAL` | `PACKED` | 至少一項、數量合法 |
| `PACKAGE.PACKED` | `LABEL` | `LABELED` | 標籤成功 |
| `PACKAGE.OPEN/PACKED` | `VOID` | `VOID` | 尚未交付（P1） |
| `DISPATCH.CREATED` | `ASSIGN` | `ASSIGNED` | fleet 屬於 carrier |
| `DISPATCH.ASSIGNED` | `ASSIGN` | `ASSIGNED` | 交接前可重分配 |
| `DISPATCH.ASSIGNED` | `HANDOVER` | `HANDED_OVER` | 包裝皆 `LABELED`、庫存足夠 |
| `DISPATCH.HANDED_OVER` | `PICKUP` | `IN_TRANSIT` | 追蹤事件 |
| `DISPATCH.IN_TRANSIT` | `DELIVER` | `DELIVERED` | 追蹤事件 |
| `DISPATCH.IN_TRANSIT` | `EXCEPTION` | `EXCEPTION` | 追蹤事件 |
| `DISPATCH.EXCEPTION` | `RESUME` | `IN_TRANSIT` | 追蹤事件 |
| `DISPATCH.EXCEPTION` | `DELIVER` | `DELIVERED` | 追蹤事件（例外後補送達） |
| `DISPATCH.EXCEPTION` | `RETURN` | `RETURNED` | P1 |
| `DISPATCH.CREATED/ASSIGNED` | `CANCEL` | `CANCELLED` | 尚未交接（P1） |

> 所有 guard 必須在後端 service 驗證；DB 的 `CHECK`／`UNIQUE` 是最後防線。不要只靠前端 disable 按鈕。

---

## 5. 資料模型（F 擁有）

> 命名：DB `snake_case`，API `camelCase`。所有表都有 `id UUID`、`created_at`、`updated_at`；可變聚合根加 `version INT DEFAULT 1`。時間用 `timestamptz`，存 UTC。

### 5.1 訂單

| Table | 主要欄位 | 約束／索引 |
| --- | --- | --- |
| `orders` | `order_no`、`status`、`customer_name`、`warehouse_id`、`has_shortage`、`version` | `order_no UNIQUE`；`(status, created_at)` index |
| `order_items` | `order_id`、`sku_id`、`sku_code`、`name`、`required_qty`、`picked_qty`、`packed_qty` | FK `order_id`；`(order_id, sku_id)` UNIQUE（同一訂單同一 SKU 一行；儲位拆分在 `pick_list_items`） |

### 5.2 揀貨

| Table | 主要欄位 | 約束／索引 |
| --- | --- | --- |
| `pick_lists` | `pick_list_no`、`order_id`、`assignee_id`、`status`、`started_at`、`completed_at`、`version` | `pick_list_no UNIQUE`；`(assignee_id, status)` index |
| `pick_list_items` | `pick_list_id`、`order_item_id`、`location_code`、`required_qty`、`picked_qty`、`short_qty`、`shortage_reason` | FK；`CHECK (picked_qty >= 0 AND short_qty >= 0)`；`(pick_list_id, order_item_id, location_code)` UNIQUE |

### 5.3 包裝與標籤

| Table | 主要欄位 | 約束／索引 |
| --- | --- | --- |
| `packages` | `package_no`、`order_id`、`status`、`weight_kg`、`length_cm`、`width_cm`、`height_cm`、`sealed_at`、`version` | `package_no UNIQUE`；`(order_id, status)` index |
| `package_items` | `package_id`、`order_item_id`、`qty` | FK；`CHECK (qty > 0)`；`(package_id, order_item_id)` unique |
| `labels` | `package_id`、`barcode`、`format`、`printed_at`、`reprint_count` | `package_id UNIQUE`（一個包裝一個有效標籤）；`barcode UNIQUE` |

### 5.4 派送

| Table | 主要欄位 | 約束／索引 |
| --- | --- | --- |
| `carriers` | `code`、`name`、`active` | `code UNIQUE` |
| `fleets` | `carrier_id`、`plate_no`、`driver_name`、`driver_phone`、`active` | `plate_no UNIQUE`；FK `carrier_id` |
| `dispatch_orders` | `dispatch_no`、`order_id`、`status`、`carrier_id`、`fleet_id`、`tracking_no`、`idempotency_key`、`handed_over_at`、`version` | `dispatch_no UNIQUE`；`idempotency_key UNIQUE`；`tracking_no UNIQUE`；partial unique `(order_id) WHERE status <> 'CANCELLED'`（MVP 一訂單一張有效派送單）；`(status, created_at)` index |
| `dispatch_packages` | `dispatch_id`、`package_id`、`active` | `(dispatch_id, package_id)` unique；partial unique `package_id WHERE active = true` |
| `cargo_handovers` | `dispatch_id`、`confirmed_by`、`receiver_name`、`handover_at`、`note`、`signature_url` | `dispatch_id UNIQUE`（一單一交接） |

### 5.5 追蹤

| Table | 主要欄位 | 約束／索引 |
| --- | --- | --- |
| `tracking_events` | `dispatch_id`、`status`、`location`、`description`、`occurred_at`、`source`、`external_event_id` | `(dispatch_id, occurred_at)` index；`(dispatch_id, source, external_event_id)` unique（可空） |

**TrackingEventStatus**：`PICKED_UP`、`IN_TRANSIT`、`OUT_FOR_DELIVERY`、`DELIVERED`、`EXCEPTION`、`RETURNED`（P1）。  
對派送單狀態的影響：`PICKED_UP` → `IN_TRANSIT`；`DELIVERED` → `DELIVERED`；`EXCEPTION` → `EXCEPTION`；`OUT_FOR_DELIVERY`／`IN_TRANSIT` 維持 `IN_TRANSIT`。

### 5.6 共用

| Table | 用途 |
| --- | --- |
| `idempotency_keys` | 建立派送單／交接的冪等紀錄（G 或共用模組實作） |
| `audit_logs` | 稽核（共用模組；F 寫入自己的 action） |

### 5.7 重要不變量

```text
sum(package_items.qty for an order_item) <= order_items.picked_qty
order_items.picked_qty <= order_items.required_qty
short_qty + picked_qty = required_qty（完成時）
一個 package 最多一張 active dispatch
一個 dispatch 最多一筆 handover
dispatch.status = HANDED_OVER 時，所有 packages 必須 LABELED
```

> 聚合數量（跨列）用 service 在交易內驗證；DB 的 `CHECK` 只能管單列。不要幻想用一個 constraint 解決所有跨列規則。
>
> `order_items.picked_qty`／`packed_qty` 是彙總快取；明細來源是 `pick_list_items`／`package_items`。兩者必須在同一個交易內更新，並用測試對帳，避免快取與明細不一致。

---

## 6. 與 E 的介面（庫存）

### 6.1 扣減時點

- 揀貨：E 保留庫存（reserved），F 只記錄實際揀貨量；**不扣 on-hand**。
- 交接：F 呼叫 E 的 `consumeForDispatch`，在同一交易內：
  - `on_hand -= qty`
  - `reserved -= qty`
  - 寫 `stock_movements`（type `DISPATCH`，ref = dispatch id）
  - 驗證 `available >= 0`、`reserved >= qty`
- 若交接失敗，整個交易 rollback，訂單／派送單／庫存都不變。

### 6.2 Port 介面（建議）

```ts
// apps/api/src/modules/inventory/contracts/inventory.port.ts（E 提供）
import type { Prisma } from '@prisma/client';

export const INVENTORY_PORT = Symbol('INVENTORY_PORT');

export interface InventoryPort {
  /** 交接時扣減；必須使用呼叫方傳入的 tx，不可另開交易 */
  consumeForDispatch(
    tx: Prisma.TransactionClient,
    input: {
      dispatchOrderId: string;
      orderId: string;
      items: { skuId: string; qty: number }[];
    },
  ): Promise<void>;

  /** 交接前驗證保留仍有效（可選，consume 內也會驗證） */
  assertReservation(
    tx: Prisma.TransactionClient,
    orderId: string,
  ): Promise<void>;
}
```

- F 以 DI 注入 `INVENTORY_PORT`；單元測試用 fake 實作。
- E 的實作不得在方法內再開 `$transaction`；否則就不是同一個原子操作。
- 若 E 尚未完成，F 先用 fake（回傳成功）開發 UI／流程，整合時切換；G 負責契約測試。
- 兩邊都要有整合測試：交接成功扣庫存、庫存不足 rollback、重複交接只扣一次。

---

## 7. API 端點（F）

Base：`/api/v1`。P0 = 10/30 Demo 必須；P1 = 11 月後加分。

### 7.1 訂單

| 優先 | Method | Path | 角色 | 說明 |
| --- | --- | --- | --- | --- |
| P0 | GET | `/orders` | Packer, Coordinator, Manager | 分頁、`status`、`orderNo` 篩選；Packer 只看 `PICKED`／待打包，Coordinator 看 `PACKED` |
| P0 | GET | `/orders/:id` | 相關角色 | 訂單＋品項＋包裝＋派送摘要 |
| P1 | POST | `/orders` | Manager | 建立訂單（若 seed 不夠用） |

### 7.2 揀貨

| 優先 | Method | Path | 角色 | 說明 |
| --- | --- | --- | --- | --- |
| P0 | GET | `/pick-lists?assignee=me&status=` | Packer, Manager | 我的清單 |
| P0 | GET | `/pick-lists/:id` | Packer, Manager | 明細 |
| P0 | POST | `/pick-lists/:id/start` | Packer | `ASSIGNED → IN_PROGRESS` |
| P0 | POST | `/pick-lists/:id/complete` | Packer | body 帶各行 `pickedQty`、`shortQty`、`shortageReason`、`version` |

### 7.3 包裝與標籤

| 優先 | Method | Path | 角色 | 說明 |
| --- | --- | --- | --- | --- |
| P0 | POST | `/orders/:orderId/packages` | Packer | 建立 `OPEN` 包裝 |
| P0 | GET | `/packages/:id` | Packer, Manager | 包裝明細 |
| P0 | POST | `/packages/:id/items` | Packer | 加入品項／數量 |
| P1 | DELETE | `/packages/:id/items/:itemId` | Packer | 封箱前移除 |
| P0 | POST | `/packages/:id/seal` | Packer | 封箱 |
| P0 | POST | `/packages/:id/label` | Packer | 產生標籤（可重複，回同一 barcode） |
| P0 | GET | `/packages/:id/label` | Packer, Manager | 下載／列印 PDF |

### 7.4 派送

| 優先 | Method | Path | 角色 | 說明 |
| --- | --- | --- | --- | --- |
| P0 | POST | `/dispatch-orders` | Coordinator | 建立；需 `Idempotency-Key` |
| P0 | GET | `/dispatch-orders` | Coordinator, Manager | 分頁、狀態／日期／車隊篩選 |
| P0 | GET | `/dispatch-orders/:id` | Coordinator, Manager | 明細＋包裝＋交接 |
| P0 | POST | `/dispatch-orders/:id/assign` | Coordinator | body `carrierId`、`fleetId`、`version` |
| P0 | POST | `/dispatch-orders/:id/handover` | Coordinator | 需 `Idempotency-Key`；body `receiverName`、`note?`、`version` |
| P1 | POST | `/dispatch-orders/:id/cancel` | Coordinator, Manager | 交接前取消 |

### 7.5 Master data 與追蹤

| 優先 | Method | Path | 角色 | 說明 |
| --- | --- | --- | --- | --- |
| P0 | GET | `/carriers?active=true` | Coordinator, Manager | 承運商清單 |
| P0 | GET | `/carriers/:id/fleets?active=true` | Coordinator, Manager | 車隊清單 |
| P0 | GET | `/dispatch-orders/:id/tracking` | 相關角色 | 狀態時間軸 |
| P0 | GET | `/tracking?dispatchNo=&orderNo=&trackingNo=` | 相關角色 | 搜尋 |
| P1 | POST | `/dispatch-orders/:id/tracking-events` | Manager | 模擬／手動新增事件 |

> 所有列表都要分頁；所有 mutation 都要 RBAC；所有 response 都遵守 [`03-api-conventions.md`](./03-api-conventions.md)。

---

## 8. 交易與併發（實作指引）

### 8.1 交接（最重要的交易）

```ts
await this.prisma.$transaction(async (tx) => {
  // 1. 悲觀鎖住派送單
  const rows = await tx.$queryRaw<DispatchRow[]>`
    SELECT id, order_id, status, version
    FROM dispatch_orders
    WHERE id = ${dispatchId}
    FOR UPDATE
  `;
  const dispatch = rows[0];
  if (!dispatch) throw new NotFoundException('NOT_FOUND');
  if (dispatch.status !== 'ASSIGNED') {
    throw new ConflictException({
      code: 'INVALID_STATE',
      message: 'Dispatch must be ASSIGNED before handover.',
      details: { currentStatus: dispatch.status },
    });
  }
  if (dispatch.version !== dto.version) {
    throw new ConflictException({
      code: 'VERSION_CONFLICT',
      message: 'Dispatch was modified by another request.',
      details: { currentVersion: dispatch.version },
    });
  }

  // 2. 驗證包裝（全部 LABELED、屬於此派送單、active）
  await this.assertPackagesReady(tx, dispatchId);

  // 3. 扣庫存（E 的 port，使用同一個 tx）
  await this.inventory.consumeForDispatch(tx, {
    dispatchOrderId: dispatchId,
    orderId: dispatch.order_id,
    items: await this.loadDispatchItems(tx, dispatchId),
  });

  // 4. 寫交接、更新派送單、更新訂單、稽核
  await tx.cargoHandover.create({ data: { ... } });
  await tx.dispatchOrder.update({
    where: { id: dispatchId },
    data: {
      status: 'HANDED_OVER',
      handedOverAt: new Date(),
      version: { increment: 1 },
    },
  });
  await tx.order.update({
    where: { id: dispatch.order_id },
    data: { status: 'DISPATCHED' },
  });
  await tx.auditLog.create({ data: { ... } });
});
```

要點：

- `FOR UPDATE` 必須在交易內；`findUnique` 不會幫你鎖。
- 所有查詢與更新都用 `tx`，不要混用 `this.prisma`。
- 庫存扣減若丟錯，整個 callback rollback；不要 catch 後吞掉。
- 交易外再做 PDF／通知；若 PDF 失敗，交接仍算成功（可重印）。
- `Idempotency-Key` 的檢查要在交易最外層，先看是否已有 response；避免重複進入交易。

### 8.2 建立派送單

```text
BEGIN
  SELECT packages ... FOR UPDATE（鎖定要派送的包裝）
  驗證：都 LABELED、同一 order、active、未被其他 active dispatch 使用
  INSERT dispatch_orders
  INSERT dispatch_packages
  UPDATE orders SET status = READY_TO_DISPATCH
  INSERT audit_logs
  INSERT idempotency_keys（或先查再寫）
COMMIT
```

- 兩個併發請求：靠 `dispatch_packages.package_id` partial unique index 讓其中一個失敗；捕捉 unique violation → 409。
- 不要只在應用層 `findFirst` 檢查「是否已被使用」；那有 TOCTOU race。
- `dispatchNo` 不要用 `COUNT(*) + 1` 產生（併發會撞號）；用 DB sequence、每日計數器加鎖，或「日期＋隨機 suffix」，並保留 `UNIQUE` 約束＋碰撞重試。

### 8.3 揀貨完成

```text
BEGIN
  SELECT pick_lists ... FOR UPDATE
  驗證 assignee、status、version
  驗證每行 picked_qty/short_qty
  UPDATE pick_list_items
  UPDATE pick_lists SET status = COMPLETED
  UPDATE orders SET status = PICKED, has_shortage = ...
  INSERT audit_logs
COMMIT
```

### 8.4 分配車隊

- 用 `UPDATE ... WHERE id = ? AND version = ? AND status IN ('CREATED','ASSIGNED')`。
- 受影響 0 列 → 區分 `VERSION_CONFLICT` 或 `INVALID_STATE`（再查一次目前狀態）。

---

## 9. 測試清單（F 的 Definition of Done）

### 9.1 單元測試（純函式／service mock）

- [ ] 每個狀態機的合法／非法轉換。
- [ ] 揀貨數量驗證：`picked + short = required`、不可超揀。
- [ ] 包裝數量驗證：跨包裝總和 ≤ 已揀量。
- [ ] 車隊與承運商關係驗證。
- [ ] 標籤 barcode 唯一、重印不變。

### 9.2 整合／E2E（真實 PostgreSQL）

- [ ] Happy path：seed 已配置訂單（含 reservation 與 pick list）→ 揀貨 → 打包 → 標籤 → 建立派送 → 分配 → 交接 → 查詢。
- [ ] 重複交接（併發）→ 一成功一 409，庫存只扣一次。
- [ ] 同一 Idempotency-Key 建立派送 → 一張單。
- [ ] 同一包裝進兩張派送單 → 一成功一 409。
- [ ] 庫存不足 → 交易 rollback，派送單仍 `ASSIGNED`。
- [ ] RBAC：Packer 不能建立派送；Coordinator 不能完成揀貨。
- [ ] 非法狀態：`CREATED` 直接交接 → 409。
- [ ] 版本衝突：舊 version 分配 → 409。
- [ ] 短揀流程 → 訂單 `hasShortage`，可繼續打包已揀品項。
- [ ] 列表分頁／篩選／排序。

### 9.3 手動 Demo 腳本（10/30）

1. 以 Packer 登入 → 看到揀貨清單 → 開始 → 完成（含一個短揀）。
2. 建立兩個包裝 → 封箱 → 產生標籤 → 列印。
3. 以 Coordinator 登入 → 看到 `PACKED` 訂單 → 建立派送單 → 分配承運商／車隊。
4. 確認交接 → 顯示成功、庫存扣減、訂單 `DISPATCHED`。
5. 配送查詢 → 看到時間軸（seed 的 `IN_TRANSIT` 事件）。
6. 重新整理／重送請求 → 不產生重複資料。

---

## 10. 待團隊確認的決策

| # | 問題 | 建議預設 | 影響 |
| --- | --- | --- | --- |
| 1 | 庫存扣減時點：揀貨 vs 交接 | **交接** | 與 E 的 reservation 契約；報表數字 |
| 2 | 短揀是否允許 | **允許，需原因** | 訂單狀態、Coordinator 處理 |
| 3 | 一張派送單是否可含多張訂單 | **MVP 不行**，P1 再做 | 資料模型、訂單狀態 |
| 4 | 訂單來源 | Seed／匯入；F 不做建立 | 是否需要訂單 CRUD |
| 5 | 承運商／車隊 CRUD | Seed＋唯讀；P1 做管理 | 是否需 Manager 頁面 |
| 6 | 追蹤資料來源 | 手動／模擬事件 | 是否接真實 API |
| 7 | 標籤格式 | A6 PDF＋Code128／QR | 列印與掃描需求 |
| 8 | 交接後可否重新分配 | **不可** | 狀態機與稽核 |
| 9 | 取消派送單 | P1；交接前可取消 | 包裝釋放、訂單回復 |
| 10 | 多倉庫 | MVP 單倉 | 權限與資料維度 |
| 11 | 訂單 `ALLOCATED` 與庫存保留由誰觸發？ | E 提供 `reserveForOrder`，或 seed 預先配置；F 只消費保留 | E／F 介面、Demo 起點 |
| 12 | 揀貨清單由誰建立、分配給 Packer？ | MVP seed；P1 Manager 從 `ALLOCATED` 訂單產生 | Packer 頁面起點、Demo 資料 |

> 決策 1、3、4、11、12 會直接影響 E／F 的介面與資料表，請最優先確認。

---

## 11. Phase 1 交付 checklist（F）

- [ ] 六個用例（含配送查詢）的 actor／precondition／main flow／exception／acceptance criteria 已確認（本文件 §3）。
- [ ] 狀態機與轉換表已確認（§4）。
- [ ] 資料模型初稿已確認（§5）。
- [ ] 與 E 的 InventoryPort 契約已確認（§6）。
- [ ] API 端點與錯誤碼已確認（§7、`03-api-conventions.md`）。
- [ ] 併發／冪等測試清單已排進 Phase 2（§9）。
- [ ] 待確認決策 1、3、4、11、12 已在團隊會議拍板（§10）。
- [ ] 將本文件拆成 GitHub issues（每個用例 1 個 epic，實作拆 task）。
- [ ] 在 Logbook 記錄：需求展開、決策、風險。

---

## 12. 建議的 Issue 拆法（Phase 2）

```text
Epic: F-1 揀貨流程
  - feat(fulfillment): pick list list/detail API
  - feat(fulfillment): start/complete pick list + state machine
  - feat(web): packer pick list page
  - test(fulfillment): pick quantity validation + concurrency

Epic: F-2 打包與標籤
  - feat(fulfillment): package CRUD + seal
  - feat(fulfillment): label PDF + barcode
  - feat(web): packing page
  - test(fulfillment): over-pack + reprint

Epic: F-3 派送單
  - feat(dispatch): create dispatch with idempotency
  - feat(dispatch): assign carrier/fleet with optimistic lock
  - feat(web): dispatch list/create/assign
  - test(dispatch): duplicate package + idempotency

Epic: F-4 交接
  - feat(dispatch): handover transaction + inventory port
  - feat(web): handover confirmation
  - test(dispatch): concurrent handover + rollback

Epic: F-5 配送查詢
  - feat(tracking): timeline + search API
  - feat(web): tracking page
  - test(tracking): pagination + RBAC

Epic: F-0 基礎
  - chore(api): seed orders/carriers/fleets
  - chore(web): F 模組路由與選單
  - docs(api): Swagger examples
```

> 每個 PR 對應一個 issue；不要一個 PR 做完所有 epic。
