# 01 — 技術棧決策（Tech Stack）

> ⚠️ **歷史文件（2026-10-24）**：本文件描述的 NestJS + PostgreSQL 方案已被 2026-10-30 的 **React + Firebase** 方案取代。現行技術棧與實作請以 [`05-f-firebase-blueprint.md`](./05-f-firebase-blueprint.md)、[`07-f-implementation-status.md`](./07-f-implementation-status.md) 與 [`README.md`](../README.md) 為準。

| 項目 | 內容 |
| --- | --- |
| 階段 | Phase 1 — 需求奠基 |
| 適用對象 | E（登入＋庫存）、F（訂單＋配送）、G（GitHub 整合＋聯調） |
| 決策狀態 | **建議採用，待全隊在 Phase 1 會議確認** |
| 最後更新 | 2026-10-24 |

> **2026-10-30 更新**：團隊已決定改用 **React + Firebase（Auth／Firestore／Cloud Functions／Blaze）**。本文件的 NestJS／PostgreSQL 選型已被 [`05-f-firebase-blueprint.md`](./05-f-firebase-blueprint.md) 取代；保留作決策歷史。

---

## 1. 決策摘要

**採用「TypeScript 全端 + 模組化單體（Modular Monolith）+ PostgreSQL」：**

| 層 | 選擇 | 版本基準 |
| --- | --- | --- |
| 前端 | React + TypeScript + Vite + Ant Design + TanStack Query | React 19 / Vite 最新穩定版 |
| 後端 | NestJS + TypeScript | NestJS 11+ |
| 資料庫 | PostgreSQL | 17（Docker image `postgres:17-alpine`） |
| ORM | Prisma | 6+ |
| 身分驗證 | JWT（Access + Refresh）＋ RBAC | `@nestjs/jwt` + Passport |
| API | REST/JSON，`/api/v1`，OpenAPI/Swagger | OpenAPI 3 |
| Monorepo | pnpm workspaces | pnpm 10+、Node.js 24 LTS |
| 本機基礎設施 | Docker Compose（PostgreSQL + Adminer） | Docker Desktop 最新穩定版 |
| CI | GitHub Actions（lint / typecheck / test / build） | — |
| 測試 | Jest + Supertest（後端）、Vitest + React Testing Library（前端） | Playwright 於 Phase 3 選配 |



---

## 2. 專案限制與選型原則

1. **3 人
2. **前後端分離**，前端 SPA 透過 RESTful API 溝通。
3. **庫存與訂單高一致性**：不能超賣、不能重複交接、不能因重試產生重複派送單。
4. **Windows 為主要開發環境**
5. 需要 **Demo、Logbook、Report、Presentation**，所以可展示性與可維護性比極致效能重要。
6. 選型原則：
   - 選團隊**學得會、除錯得動**的技術，不選最潮的。
   - **一個資料庫、一個後端服務、一個 repo**；Phase 1 不引入分散式系統。
   - 一致性靠**交易邊界＋約束＋狀態機**，不是靠前端補救。
   - 任何新工具都要能回答：「它解決了哪個現在真的會痛的問題？」

---

## 3. 組合

### 3.1 TypeScript 全端

- 前端與後端共用語言，E／F／G 可以互相 review、互相支援。
- `packages/shared` 放角色、狀態 enum、API 型別，避免前端與後端各寫一份、改一邊忘一邊。
- NestJS 的模組化結構天然對應 WMS 的 bounded context（auth、inventory、orders、dispatch），比 Express 自由但容易長成義大利麵的專案更適合三人協作。

### 3.2 NestJS 模組化單體

- Controller / Service / DTO / Guard 的界線清楚，適合分工。
- 內建 DI、Guard、Interceptor、Swagger 整合，登入與 RBAC 可以直接套用到全部模組。
- **庫存扣減與派送交接可以在同一個 PostgreSQL 交易內完成**，不需要 Saga、Outbox、補償交易。
- 若拆成微服務，F 的「交接確認」要同時更新派送單與庫存，就必須處理分散式交易；這對三人課程專案是純粹的風險，不是加分項。

### 3.3 PostgreSQL

- 完整 ACID、外鍵、`CHECK`、`UNIQUE`、partial unique index、`SELECT ... FOR UPDATE`。
- 交易式 DDL 與清楚的鎖行為，對「庫存流水＋餘額」模型很友善。
- Prisma 對 PostgreSQL 的支援成熟，migration 流程單純。
- **MySQL 8 也具備 ACID，並非不能做**；本專案選 PostgreSQL 是因為約束、索引與交易語意用起來更直接。若課程硬性要求 MySQL，請在 Phase 1 就決定並全隊統一，**不要中途更換**（見 §10）。

### 3.4 Prisma

- Schema 即文件，`prisma migrate dev` 產生可提交的 migration。
- 型別安全，前端／後端欄位改名時比較容易抓到錯誤。
- 複雜加鎖場景可用 `$queryRaw` 寫明確 SQL，不會被 ORM 綁死。
- 相較 TypeORM，Prisma 的入門與 migration 體驗更一致；三人團隊不需要花時間處理 ORM 的 decorator／relation 細節。

### 3.5 React + Ant Design

- WMS 是典型的「表格＋表單＋狀態標籤＋列印」管理後台，Ant Design 的 Table、Form、Descriptions、Steps、Tag 可直接重用。
- TanStack Query 管理伺服器狀態（快取、重試、失效），避免把 API 資料塞進 Redux 造成同步問題。
- React 19 + Vite 的開發伺服器啟動快，Demo 前的迭代成本低。
- 若團隊已熟 Vue，**前端可換成 Vue 3 + Element Plus**，後端契約與資料庫設計完全不變；這是最安全的替代方案。

---

## 4. 選型比較（為什麼不是其他選項）

### 4.1 後端


| FastAPI + Python | 開發快、Pydantic 強、文件自動生成 | 前後端語言不同、共用型別較麻煩；三人分工時 interface 容易漂移 | |


### 4.2 前端

| 選項 | 優點 | 問題 | 結論 |
| --- | --- | --- | --- |
| **React + Ant Design** | 管理後台元件完整、生態大、與 TS 整合好 | 需要理解 hooks／query 快取 | **採用** |
| Vue 3 + Element Plus | 中文資源多、模板直覺、上手快 | 與 NestJS 的 TS 型別共用較弱 | 團隊較熟 Vue 時可替換 |

### 4.3 資料庫

| 選項 | 優點 | 問題 | 結論 |
| --- | --- | --- | --- |
| **PostgreSQL 17** | 約束／索引／鎖／交易語意完整、Prisma 支援好 | 團隊若只學過 MySQL 需熟悉 `psql`／連線字串 | **採用** |
| MySQL 8 | 中文課程常見、工具多、InnoDB 也支援交易與列鎖 | 部分約束與索引表達力較弱；轉換需改 schema | 課程硬性要求時可用 |

> 一致性不是「換資料庫就會變好」。真正決定成敗的是：**交易範圍、鎖策略、唯一約束、冪等設計、狀態機**。資料庫只提供工具。

### 4.4 ORM

| 選項 | 優點 | 問題 | 結論 |
| --- | --- | --- | --- |
| **Prisma** | 型別安全、migration 清楚、DX 好 | 悲觀鎖需 `$queryRaw` | **採用** |
| TypeORM | Entity／relation 直覺、`setLock('pessimistic_write')` 方便 | migration 與 decorator 細節較多、型別推導較弱 | 備選 |

---

## 5. 系統架構

```text
┌───────────────────────────┐        HTTPS / JSON        ┌──────────────────────────────┐
│  React SPA (Vite, :5173)  │  ───────────────────────▶  │  NestJS API (:3000)          │
│  Ant Design + TanStack     │  ◀───────────────────────  │  JWT / RBAC / Swagger        │
│  Query + React Router      │        REST /api/v1        │  Modular Monolith            │
└───────────────────────────┘                            └──────────────┬───────────────┘
                                                                        │ Prisma
                                                                        ▼
                                                          ┌──────────────────────────────┐
                                                          │  PostgreSQL 17 (:5432)       │
                                                          │  Docker Compose              │
                                                          └──────────────────────────────┘
```

### 5.1 模組邊界

| 模組 | 負責人 | 職責 | 擁有的資料表（主要） |
| --- | --- | --- | --- |
| `auth` / `users` | E | 登入、JWT、Refresh、RBAC、使用者 | `users`、`refresh_tokens` |
| `inventory` | E | 入庫、上架、盤點、調整、庫存餘額／流水／保留 | `stock_balances`、`stock_movements`、`stock_reservations`、`stock_adjustments` |
| `orders` | F | 訂單查詢、訂單狀態 | `orders`、`order_items` |
| `fulfillment` | F | 揀貨清單、打包、標籤 | `pick_lists`、`pick_list_items`、`packages`、`package_items`、`labels` |
| `dispatch` | F | 派送單、承運商／車隊、交接 | `dispatch_orders`、`dispatch_packages`、`cargo_handovers`、`carriers`、`fleets` |
| `tracking` | F | 配送查詢、追蹤事件 | `tracking_events` |
| 共用 | G／全隊 | CI、OpenAPI、共用 enum、稽核 | `audit_logs`、`idempotency_keys` |

**模組規則（很重要）：**

1. 每個模組只直接寫自己擁有的表。
2. 跨模組讀寫一律透過對方的 **Service／Port**，不要跨模組直接 `prisma.inventory...`。
3. 需要原子性的跨模組操作（例如交接＋扣庫存）由呼叫方開啟交易，**把 `tx` 傳進被呼叫方的 service**。
4. 跨模組的型別與 enum 放 `packages/shared`；不要從 `apps/api` 深處 import 另一個模組的內部檔案。
5. 模組之間禁止循環依賴；若出現，代表邊界設計有問題，先回到 Phase 1 用例討論。

### 5.2 為什麼不是微服務

- 庫存與派送必須強一致；微服務會把一個本地交易變成 Saga，出錯時要補償，測試與 Demo 風險大幅上升。
- 模組化單體保留「未來可拆」的邊界，但現在用一個 process、一個 DB 解決問題。

---

## 6. 高一致性設計（本專案的核心）

> 這一節是 E 與 F 的共同契約。程式碼可以晚點寫，但規則必須在 Phase 1 講清楚。

### 6.1 庫存模型：流水帳 + 餘額，不以「直接改數量」為真來源

E 的 inventory 模組應有：

- `stock_movements`：**append-only** 的 on-hand 流水帳。每一筆實際入出庫都有一列，記錄 `type`、`qty_delta`、`ref_type`、`ref_id`、`actor_id`、`created_at`。
- `stock_balances`：目前 `on_hand`、`reserved`，以 `(warehouse_id, sku_id)` 唯一。
- `stock_reservations`：訂單配置／揀貨保留，狀態 `ACTIVE`、`RELEASED`、`CONSUMED`。

不變量：

```text
available = on_hand - reserved >= 0
```

- **on_hand 變動**：在同一個交易內更新 `stock_balances` 並寫入 `stock_movements`。
- **reserved 變動**：在同一個交易內更新 `stock_balances` 並新增／更新 `stock_reservations`；reservation 不是 on-hand 流水，**不寫** `stock_movements`，但可寫 audit。
- **交接**：`on_hand` 與 `reserved` 同時減少，並寫一筆 `type = DISPATCH` 的 movement。
- 前端不得直接送「新數量」；只能送「動作＋數量」（例如揀貨 3 件、交接扣減 3 件），由後端驗證。
- 定期以流水帳重算 on-hand 餘額，作為對帳／測試手段（不一定要做排程，測試中可驗證）。

### 6.2 交易邊界

| 操作 | 必須在同一個 DB 交易內完成 | 鎖／衝突策略 | 冪等策略 |
| --- | --- | --- | --- |
| 建立保留（配置庫存） | 檢查 available、寫 reservation、更新 reserved | `stock_balances` 列 `FOR UPDATE` | 同一訂單重複配置以唯一約束阻擋 |
| 揀貨完成 | 驗證保留量、寫揀貨明細、更新揀貨單／訂單狀態 | 揀貨單列 `FOR UPDATE`＋保留列鎖 | 狀態守衛（只允許 `IN_PROGRESS → COMPLETED`） |
| 建立派送單 | 驗證包裝未被其他有效派送單佔用、寫派送單與關聯 | `dispatch_packages.package_id` partial unique index | `Idempotency-Key`＋唯一鍵 |
| 分配車隊 | 驗證 carrier/fleet 關係、更新派送單 | `version` 樂觀鎖 | `version` 不符回 409 |
| 確認交接 | 鎖派送單、驗證狀態與包裝、寫交接紀錄、更新派送單、扣庫存、消耗保留 | 派送單列 `FOR UPDATE`＋庫存列 `FOR UPDATE` | 狀態守衛＋`Idempotency-Key` |
| 配送狀態更新 | 寫 `tracking_events`、必要時更新派送單狀態 | 事件 append-only；狀態機守衛 | `(dispatch_id, source, external_event_id)` 唯一（若有外部 ID） |

**實作原則：**

- 使用 **Read Committed + 明確列鎖** 作為預設；只有在多列不變量難以用鎖表達時，才考慮 `Serializable` 並加上重試。
- 不要在交易內呼叫外部 HTTP API（會拉長持鎖時間）；外部呼叫放在交易前後，用狀態機與補償處理。
- 交易內只做必要的資料庫操作；標籤 PDF 產生、寄信、通知都放到交易外。

### 6.3 悲觀鎖範例（Prisma）

```ts
await prisma.$transaction(async (tx) => {
  const rows = await tx.$queryRaw<
    { id: string; on_hand: number; reserved: number }[]
  >`
    SELECT id, on_hand, reserved
    FROM stock_balances
    WHERE warehouse_id = ${warehouseId} AND sku_id = ${skuId}
    FOR UPDATE
  `;

  const balance = rows[0];
  if (!balance || balance.on_hand - balance.reserved < qty) {
    throw new ConflictException('INSUFFICIENT_AVAILABLE_STOCK');
  }

  await tx.stockBalances.update({
    where: { id: balance.id },
    data: { reserved: { increment: qty } },
  });

  await tx.stockReservation.create({
    data: {
      orderId,
      warehouseId,
      skuId,
      qty,
      status: 'ACTIVE',
    },
  });
});
```

> 注意：`FOR UPDATE` 的欄位與表名要和 Prisma schema 的 `@@map`／`@map` 一致；把這類 SQL 集中在 repository／service，不要散落在 controller。

### 6.4 樂觀鎖

- `orders`、`dispatch_orders`、`packages`、`pick_lists` 等可變動聚合根加 `version INT NOT NULL DEFAULT 1`。
- 更新時使用條件式更新：

```sql
UPDATE dispatch_orders
SET status = 'ASSIGNED', carrier_id = $1, fleet_id = $2,
    version = version + 1, updated_at = now()
WHERE id = $3 AND version = $4 AND status IN ('CREATED', 'ASSIGNED');
```

- 受影響列數為 0 → 回 `409 VERSION_CONFLICT` 或 `409 INVALID_STATE`，由前端重新整理。
- API 回傳新的 `version`，前端下一次操作帶回。

### 6.5 冪等性（Idempotency）

- 對「建立派送單」、「確認交接」等**有副作用且可能被重試**的 POST，要求 `Idempotency-Key` header（UUID）。
- `idempotency_keys` 表：`key`、`user_id`、`endpoint`、`request_hash`、`response_status`、`response_body`、`created_at`；唯一鍵 `(user_id, endpoint, key)`。
- 收到重複 key：
  - 請求內容 hash 相同 → 回傳第一次的 response（不重做）。
  - hash 不同 → `409 IDEMPOTENCY_KEY_REUSED`。
- 保留期限 24 小時即可；過期資料可清除。
- 併發同一個 key：靠唯一鍵讓其中一個寫入失敗，捕捉後讀取已存的 response 回傳；**不要只靠先查後寫**（TOCTOU）。
- 前端在按下按鈕後立即 disable，並在網路錯誤時用同一個 key 重試；這是最後一道防線，不是唯一防線。

### 6.6 狀態機

- 所有狀態轉換寫成**純函式 transition map**，例如：

```ts
const DISPATCH_TRANSITIONS: Record<DispatchStatus, DispatchAction[]> = {
  CREATED: ['ASSIGN', 'CANCEL'],
  ASSIGNED: ['ASSIGN', 'HANDOVER', 'CANCEL'],
  HANDED_OVER: ['MARK_IN_TRANSIT'],
  IN_TRANSIT: ['MARK_DELIVERED', 'MARK_EXCEPTION'],
  DELIVERED: [],
  CANCELLED: [],
  EXCEPTION: ['RESUME', 'MARK_DELIVERED', 'RETURNED'],
};
```

- Controller 只暴露「動作」端點（`/assign`、`/handover`），**不要**暴露 `PATCH /status` 讓前端任意改狀態。
- 非法轉換一律 `409 INVALID_STATE`，並在錯誤訊息中回傳目前狀態與允許的動作。
- 狀態機純函式要寫單元測試，涵蓋每個合法／非法轉換。

### 6.7 資料庫約束是最後防線

- 數量欄位：`CHECK (qty > 0)`、`CHECK (picked_qty >= 0)`、`CHECK (short_qty >= 0)`。
- 唯一：`order_no`、`pick_list_no`、`package_no`、`dispatch_no`、`barcode`、`tracking_no`。
- 防止一個包裝同時出現在兩張有效派送單：

```sql
CREATE UNIQUE INDEX uq_active_package_dispatch
ON dispatch_packages (package_id)
WHERE active = true;
```

- 交接紀錄：`cargo_handovers.dispatch_id UNIQUE`，同一派送單只能有一筆交接。
- 外鍵一律建立；不要靠應用層「記得檢查」。

### 6.8 稽核

- `audit_logs`：`actor_id`、`action`、`entity_type`、`entity_id`、`before JSONB`、`after JSONB`、`request_id`、`created_at`。
- 必稽核：庫存調整審批、揀貨完成、派送建立、車隊分配、交接確認、取消。
- 稽核寫入與業務寫入同一個交易；不要用非同步方式處理稽核（交易失敗時會漏記）。

### 6.9 併發測試（Definition of Done 的一部分）

- 兩個請求同時對同一派送單 `handover` → 只有一個成功，另一個 409，且 `cargo_handovers` 只有一列。
- 兩個請求同時建立同一 `Idempotency-Key` 的派送單 → 只有一張派送單，兩個回應一致。
- 兩個揀貨員同時對同一保留量揀貨 → 不得超揀、不得負庫存。
- 同一個包裝同時被兩張派送單選取 → 只有一張成功。
- 這些測試用 Jest + Supertest 對真實 PostgreSQL 執行，不用 mock 資料庫。

---

## 7. API 與契約

- REST/JSON，base path `/api/v1`，資源用複數名詞。
- OpenAPI 由 `@nestjs/swagger` 產生，Swagger UI 在 `/api/docs`。
- 前端型別由 OpenAPI 產生（`openapi-typescript`），避免手寫 DTO 漂移；`packages/shared` 放 enum、角色、狀態等穩定定義與產生的 `api-types.ts`。
- 成功／錯誤 envelope、分頁、日期、冪等、錯誤碼詳見 [`03-api-conventions.md`](./03-api-conventions.md)。
- 任何跨模組契約變更（例如 F 需要 E 的庫存扣減介面）必須先改文件與型別，再改實作；PR 需標註受影響模組。

---

## 8. 安全基線（課程專案也要做）

1. 密碼使用 `bcryptjs`（純 JS，避免 Windows 原生編譯問題），cost ≥ 12；種子帳號只用於本機。
2. Access token 15 分鐘、Refresh token 7 天並輪替；Refresh token 以 HttpOnly cookie 或安全儲存。
3. 所有 API 預設需要 JWT；公開端點（登入、健康檢查）明確標記 `@Public()`。
4. RBAC 以角色＋資源動作控管；前端隱藏按鈕不等於權限控管。
5. DTO 使用 `class-validator`，`whitelist: true`、`forbidNonWhitelisted: true`，避免 mass assignment。
6. CORS 只允許 `http://localhost:5173`（開發）與正式前端網域。
7. 登入端點加 rate limit（`@nestjs/throttler`，例如 5 次／分鐘）。
8. `.env` 不進 Git；CI 用 GitHub Secrets；log 不印 token、密碼、個資。
9. 使用 Prisma 參數化查詢；`$queryRaw` 一律用 tagged template，不字串拼接。
10. 交接簽名／照片若上傳，存本機 `uploads/`（已 gitignore），檔名用 UUID，限制類型與大小。

---

## 9. 非目標（Phase 1 明確不做）

- 微服務、訊息佇列（Kafka/RabbitMQ）、Redis、Kubernetes。
- 事件溯源（Event Sourcing）、CQRS、Saga。
- 多倉庫、跨倉調撥（除非老師要求）。
- 真實承運商 API 串接、GPS 即時追蹤；MVP 用模擬／手動事件。
- 條碼槍硬體整合；先用瀏覽器列印 PDF／HTML 標籤。
- 複雜報表引擎／BI；先用基本查詢與匯出。
- GraphQL、gRPC。

> 把上述項目寫進 Report 的「未來展望」即可，不要拉進 Phase 2 的 critical path。

---

## 10. 替代方案與切換成本

| 若… | 調整方式 | 成本 |
| --- | --- | --- |
| 課程硬性要求 MySQL 8 | Prisma `provider = "mysql"`、重建 migration；避開 PostgreSQL 專屬型別／partial index（改用應用層＋普通唯一鍵） | 中；必須在 Phase 1 決定 |
| 團隊只熟 Java | 後端改 Spring Boot 3 + Spring Data JPA + PostgreSQL，前端與 API 契約不變 | 高；需重寫 scaffold |
| 團隊只熟 Vue | 前端改 Vue 3 + Element Plus + Pinia + Vue Query，後端不變 | 低—中 |
| 不想用 Docker | 原生安裝 PostgreSQL 17 與 pgAdmin；README 已提供步驟 | 低 |
| 不想用 Prisma | TypeORM 或 Drizzle；交易／鎖規則不變 | 中 |

**唯一不建議的選項**：Phase 2 才換資料庫或後端框架。這會讓 E／F 的分工與 migration 全部重來。

---

## 11. 風險與對策

| 風險 | 影響 | 對策 |
| --- | --- | --- |
| 團隊不熟 NestJS／Prisma | Phase 2 前期卡住 | G 在 Phase 1 建好 scaffold；第一週做 1 小時內部教學＋一個垂直切片（login → 一個 CRUD） |
| Windows／Docker／WSL2 問題 | 環境不一致、Demo 風險 | 統一 Docker Compose；README 疑難排解；避免中文與 OneDrive 路徑 |
| 跨模組契約漂移 | 整合時才發現欄位不同 | OpenAPI 為準；共用 enum；PR 需標註契約變更；G 負責整合測試 |
| 交易／鎖寫錯 | 超賣、重複交接 | 照 §6 的原則；關鍵操作寫併發測試；code review 必看交易邊界 |
| 範圍膨脹 | 做不完 | §9 非目標；每個 PR 對應一個用例／驗收條件 |
| Postgres 與課程 MySQL 要求衝突 | 後期改 schema | Phase 1 就確認；必要時現在切換 |
| 只有一個人會用 Git | 合併混亂 | 分支規範＋PR 模板；G 負責 repo 設定與第一次示範 |

---

## 12. 結論

- **技術棧**：React 19 + TS + Vite + Ant Design／NestJS 11 + Prisma／PostgreSQL 17／pnpm monorepo。
- **架構**：模組化單體，auth、inventory、orders、fulfillment、dispatch、tracking 六個模組，單一 PostgreSQL。
- **一致性**：交易邊界＋列鎖／樂觀鎖＋唯一約束＋冪等鍵＋狀態機＋稽核，並用併發測試驗證。
- **下一步**：G 依 [`02-repo-structure-and-git-workflow.md`](./02-repo-structure-and-git-workflow.md) 建 repo 與 CI；E／F 依 [`03-api-conventions.md`](./03-api-conventions.md) 與 [`04-f-module-blueprint.md`](./04-f-module-blueprint.md) 拆 issue。
