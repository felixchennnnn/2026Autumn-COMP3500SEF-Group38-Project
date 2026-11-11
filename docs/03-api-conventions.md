# 03 — REST API 契約規範

> ⚠️ **歷史文件（2026-10-24）**：MVP 最終於 2026-10-30 改用 Firebase Callable Functions（見 [`05-f-firebase-blueprint.md`](./05-f-firebase-blueprint.md) §7），本文件的 REST／OpenAPI 規範不再是指定契約。錯誤碼、zod 驗證與冪等原則仍被 callable 沿用。

| 項目 | 內容 |
| --- | --- |
| 階段 | Phase 1 — 需求奠基 |
| 適用對象 | E、F、G（前端與後端都必須遵守） |
| 目的 | 讓三個人不用口頭猜測欄位、錯誤碼與交易行為 |
| 最後更新 | 2026-10-24 |

> **2026-10-30 更新**：API 已從 REST／OpenAPI 改為 **Firestore SDK 讀取 + Cloud Functions callable 寫入**；錯誤碼映射、idempotency、transaction 與 response 格式見 [`05-f-firebase-blueprint.md`](./05-f-firebase-blueprint.md) §5、§8。本文件的 REST 契約只作歷史參考。

---

## 1. 基本原則

1. **API 是契約**：前端與後端以 OpenAPI 為準，不以口頭或聊天訊息為準。
2. **資源導向**：URL 用複數名詞；狀態轉換用「動作子資源」，不要讓前端任意 `PATCH status`。
3. **伺服器是唯一真相**：數量、狀態、庫存只能由後端驗證與變更；前端不得送「最終數量」取代業務動作。
4. **向後相容優先**：新增欄位可以；改名／刪除欄位視為 breaking change，需全隊同意並更新版本或文件。
5. **錯誤要可程式處理**：固定 envelope、固定 `code`，前端不解析中文訊息。
6. **所有時間存 UTC**，回應用 ISO 8601；顯示時再轉 `Asia/Taipei`。

---

## 2. Base URL 與版本

```text
http://localhost:3000/api/v1
```

- 正式環境：`https://<host>/api/v1`。
- 版本只在 **breaking change** 時升為 `/api/v2`；新增欄位不升版。
- 健康檢查不掛版本：`GET /health`。
- Swagger UI：`GET /api/docs`；OpenAPI JSON：`GET /api/docs-json`。

---

## 3. 命名與資料格式

| 項目 | 規則 | 範例 |
| --- | --- | --- |
| URL path | kebab-case、複數名詞 | `/dispatch-orders`、`/pick-lists` |
| JSON 欄位 | camelCase | `dispatchNo`、`handedOverAt` |
| DB 欄位 | snake_case（Prisma `@map`） | `dispatch_no`、`handed_over_at` |
| Enum 值 | UPPER_SNAKE_CASE | `HANDED_OVER`、`IN_TRANSIT` |
| ID | UUID 字串 | `"0199f0c2-..."` |
| 人類可讀編號 | 獨立欄位 | `dispatchNo: "DSP-20261024-0007"` |
| 數量 | 整數 | `qty: 3` |
| 重量／尺寸 | 字串十進位或 `number`，固定精度 | `weightKg: "12.500"` |
| 金額 | 最小貨幣單位整數（若未來需要） | `amountCents: 12500` |
| 時間 | ISO 8601 UTC | `"2026-10-24T08:15:30.000Z"` |
| 布林 | `true` / `false`，不用 0/1 | `active: true` |

> 不要在 API 回傳 Prisma 的 `Date` 物件或 `BigInt`；由 serializer 轉字串。

---

## 4. 驗證與授權

### 4.1 Header

```http
Authorization: Bearer <accessToken>
Content-Type: application/json
X-Request-Id: <optional, client-generated UUID>
Idempotency-Key: <required for selected POST>
```

### 4.2 角色

角色 enum 放 `packages/shared/src/roles.ts`：

```ts
export enum Role {
  WAREHOUSE_MANAGER = 'WAREHOUSE_MANAGER',
  WAREHOUSE_STAFF = 'WAREHOUSE_STAFF',
  PACKER = 'PACKER',
  LOGISTICS_COORDINATOR = 'LOGISTICS_COORDINATOR',
}
```

- 後端以 `@Roles(Role.PACKER)` + `RolesGuard` 控管；預設拒絕。
- 前端隱藏選單只是一致性，不是安全機制。
- 401：未登入／token 無效或過期；403：已登入但角色無權。

### 4.3 登入端點（E 負責）

```http
POST /api/v1/auth/login
{
  "email": "packer@wms.local",
  "password": "Dev@12345"
}
```

```json
{
  "data": {
    "accessToken": "<jwt>",
    "expiresIn": 900,
    "user": {
      "id": "uuid",
      "name": "Packer Demo",
      "email": "packer@wms.local",
      "role": "PACKER",
      "warehouseId": "uuid"
    }
  }
}
```

- Refresh token 建議放 HttpOnly cookie，不放在 response body。
- 若使用 cookie，前後端都要開 credentials：CORS `credentials: true`、前端 axios `withCredentials: true`，並設定 `SameSite=Lax`（正式環境 `Secure`）。
- `POST /auth/refresh` 輪替 refresh token；`POST /auth/logout` 撤銷。
- 登入失敗一律回 `401 INVALID_CREDENTIALS`，不要區分「帳號不存在」與「密碼錯誤」。

---

## 5. 回應格式

### 5.1 成功（單一資源）

```json
{
  "data": {
    "id": "0199f0c2-7f1e-7c3a-9a4e-2b8d6c1f0a11",
    "dispatchNo": "DSP-20261024-0007",
    "status": "CREATED",
    "version": 1,
    "createdAt": "2026-10-24T08:15:30.000Z"
  }
}
```

### 5.2 成功（列表）

```json
{
  "data": [
    { "id": "uuid", "dispatchNo": "DSP-20261024-0007", "status": "ASSIGNED" }
  ],
  "meta": {
    "page": 1,
    "pageSize": 20,
    "total": 57,
    "totalPages": 3
  }
}
```

### 5.3 錯誤

```json
{
  "error": {
    "code": "INVALID_STATE",
    "message": "Dispatch order cannot be handed over in status CREATED.",
    "details": {
      "currentStatus": "CREATED",
      "allowedActions": ["ASSIGN", "CANCEL"]
    },
    "requestId": "4c1f0d3e-..."
  }
}
```

- `message` 用英文（利於 log／測試）；前端依 `code` 顯示在地化文案。
- `details` 只放可安全揭露的資訊，不要放 SQL、stack trace、內部路徑。
- `requestId` 必須回傳，方便對 Log。

### 5.4 HTTP Status Code

| Code | 使用時機 |
| --- | --- |
| `200 OK` | 查詢成功、動作成功但有 response body |
| `201 Created` | 建立資源；可附 `Location` header |
| `204 No Content` | 成功但無 body（例如刪除資源） |
| `400 Bad Request` | DTO 格式錯誤、欄位缺失、非法查詢參數 |
| `401 Unauthorized` | 未登入、token 無效／過期 |
| `403 Forbidden` | 已登入但角色無權 |
| `404 Not Found` | 資源不存在（或無權看到，避免 enumeration） |
| `409 Conflict` | 狀態不允許、版本衝突、重複派送、庫存不足 |
| `422 Unprocessable Entity` | **本專案不用**；業務規則錯誤一律 `409` |
| `429 Too Many Requests` | Rate limit |
| `500 Internal Server Error` | 未預期錯誤；回傳通用訊息＋requestId |

> 不要用 `200` 包一個 `{ success: false }`；HTTP status 要反映結果。

---

## 6. 分頁、排序、篩選

### 6.1 Query 參數

```http
GET /api/v1/dispatch-orders?page=1&pageSize=20&status=ASSIGNED&carrierId=...&sort=-createdAt
```

- `page`：從 1 開始，預設 1。
- `pageSize`：預設 20，最大 100；超過回 400。
- `sort`：逗號分隔，`-` 代表降序；只允許白名單欄位（`createdAt`、`dispatchNo`、`status`）。
- 篩選參數一律明確命名（`status`、`carrierId`、`dateFrom`、`dateTo`），不要做通用 `q` 查所有欄位（除非是搜尋端點）。
- 日期區間：`dateFrom` / `dateTo` 用 ISO 8601；後端以 `Asia/Taipei` 的日界線換算成 UTC 查詢。

### 6.2 穩定性

- 列表預設排序 `-createdAt`，並以 `id` 作為 tie-breaker，避免同時間資料跳動。
- Phase 1 用 offset pagination 即可；資料量變大再考慮 cursor。

---

## 7. 冪等性（Idempotency）

### 7.1 適用端點

| 端點 | 是否要求 `Idempotency-Key` |
| --- | --- |
| `POST /dispatch-orders` | **是** |
| `POST /dispatch-orders/:id/handover` | **是** |
| `POST /orders/:id/packages` | 建議 |
| `POST /packages/:id/label` | 可重複呼叫，回傳同一 barcode；不強制 |
| `POST /pick-lists/:id/complete` | 狀態守衛即可；可選 |

### 7.2 行為

1. 第一次請求：正常執行，儲存 response（status + body）與 request hash。
2. 重送相同 key + 相同 body：回傳第一次的 status/body，**不重做副作用**。
3. 相同 key + 不同 body：`409 IDEMPOTENCY_KEY_REUSED`。
4. Key 格式：UUID v4；由前端在「使用者按下確認」時產生，重試時沿用。
5. 保存 24 小時；過期後可視為新請求。

### 7.3 與狀態守衛的差別

- 冪等鍵處理「同一個請求被重送」。
- 狀態機處理「伺服器已經進入下一個狀態，不能再做」。
- 兩者都要有；不能只用其中一個。

---

## 8. 併發控制（樂觀鎖）

- 可變資源回傳 `version`（整數）。
- 更新請求必須帶 `version`：

```json
{
  "carrierId": "uuid",
  "fleetId": "uuid",
  "version": 3
}
```

- 後端以 `WHERE id = ? AND version = ?` 更新；失敗回：

```json
{
  "error": {
    "code": "VERSION_CONFLICT",
    "message": "The resource was modified by another request.",
    "details": { "currentVersion": 4 },
    "requestId": "..."
  }
}
```

- 前端收到 `VERSION_CONFLICT` 後重新 fetch，讓使用者確認最新狀態再操作；**不要自動重送**。

---

## 9. 動作端點（State Transition）

狀態轉換用 `POST /<resource>/:id/<action>`：

```text
POST /api/v1/pick-lists/:id/start
POST /api/v1/pick-lists/:id/complete
POST /api/v1/packages/:id/seal
POST /api/v1/packages/:id/label
POST /api/v1/dispatch-orders/:id/assign
POST /api/v1/dispatch-orders/:id/handover
POST /api/v1/dispatch-orders/:id/cancel
```

- 不要提供 `PATCH /dispatch-orders/:id { "status": "HANDED_OVER" }`。
- 動作端點回傳更新後的資源（含新 `version`）。
- 非法轉換回 `409 INVALID_STATE`，`details.allowedActions` 告訴前端下一步。

---

## 10. 錯誤碼表（F 模組最小集合）

| Code | HTTP | 意義 | 前端處理 |
| --- | --- | --- | --- |
| `VALIDATION_ERROR` | 400 | DTO／query 格式錯誤 | 顯示欄位錯誤 |
| `UNAUTHORIZED` | 401 | 未登入或 token 無效 | 導向登入 |
| `TOKEN_EXPIRED` | 401 | access token 過期 | 嘗試 refresh，失敗則登入 |
| `FORBIDDEN` | 403 | 角色無權 | 顯示無權限 |
| `NOT_FOUND` | 404 | 資源不存在 | 顯示空狀態 |
| `INVALID_STATE` | 409 | 目前狀態不允許此動作 | 重新 fetch＋提示 |
| `VERSION_CONFLICT` | 409 | 樂觀鎖衝突 | 重新 fetch |
| `IDEMPOTENCY_KEY_REUSED` | 409 | 同 key 不同內容 | 顯示錯誤，勿自動重試 |
| `INSUFFICIENT_AVAILABLE_STOCK` | 409 | 可用庫存不足 | 顯示缺貨數量 |
| `PICK_QTY_EXCEEDED` | 409 | 揀貨量超過需求／保留量 | 標示該行 |
| `PACK_QTY_EXCEEDED` | 409 | 包裝量超過已揀量 | 標示該行 |
| `PACKAGE_NOT_LABELED` | 409 | 包裝尚未產生標籤 | 先產生標籤 |
| `PACKAGE_ALREADY_DISPATCHED` | 409 | 包裝已被有效派送單佔用 | 重新整理清單 |
| `MULTI_ORDER_NOT_SUPPORTED` | 400 | MVP 不支援跨訂單合併派送 | 拆成多張派送單 |
| `PARTIAL_DISPATCH_NOT_SUPPORTED` | 400 | MVP 不支援只派送部分包裝 | 選取全部包裝 |
| `FLEET_CARRIER_MISMATCH` | 400 | 車隊不屬於承運商 | 重新選車隊 |
| `HANDOVER_ALREADY_COMPLETED` | 409 | 已交接（非冪等重送） | 顯示已完成 |
| `RATE_LIMITED` | 429 | 請求過多 | 稍後重試 |
| `INTERNAL_ERROR` | 500 | 未預期錯誤 | 顯示 requestId 請工程師查 |

> 新增錯誤碼時，同步更新本表與 `packages/shared`（若前端需要 mapping）。

---

## 11. OpenAPI 工作流

1. 後端 DTO 使用 `@ApiProperty`／NestJS Swagger CLI plugin；每個 controller 加 `@ApiTags`、`@ApiOperation`、`@ApiResponse`。
2. Swagger 在 `/api/docs`；JSON 在 `/api/docs-json`。
3. 產生／更新 `docs/api/openapi.json`：

   ```bash
   pnpm --filter @wms/api openapi:generate
   ```

4. 前端型別：

   ```bash
   pnpm api:types
   # openapi-typescript docs/api/openapi.json -o packages/shared/src/api-types.ts
   ```

5. PR 若變更 API，必須包含 `openapi.json` 與 `api-types.ts` 的更新；CI 可比對是否同步。
6. 每個端點至少有一個 request／response 範例；錯誤 response 也要定義 schema。

---

## 12. 模組之間的合作

### 12.1 前端 → 後端

一律走 REST；不要在 frontend 直接連資料庫或呼叫 Prisma。

### 12.2 後端模組 → 後端模組

- **不要**用 HTTP 呼叫自己的另一個模組（會多一層網路、失去交易）。
- 用 NestJS DI 注入對方的 service／port。
- 需要原子性時，呼叫方開 `prisma.$transaction`，把 `tx` 傳給對方：

```ts
// F 的 dispatch.service.ts
await this.prisma.$transaction(async (tx) => {
  const dispatch = await this.dispatchRepo.lockById(tx, dispatchId);
  assertTransition(dispatch.status, 'HANDOVER');

  await this.inventory.consumeForDispatch(tx, {
    dispatchOrderId: dispatch.id,
    orderId: dispatch.orderId,
    items: dispatch.items,
  });

  await this.handoverRepo.create(tx, { ... });
  await this.dispatchRepo.markHandedOver(tx, dispatch.id, nextVersion);
});
```

- E 提供的 `InventoryPort` 必須接受 `tx`，**不可在內部另開交易**（否則就不是同一個原子操作）。
- 若未來真的拆成獨立服務，才需要 outbox／saga；本專案 Phase 1 明確不做。

### 12.3 契約變更流程

1. 開 issue，說明哪個模組、哪個欄位／端點、為何要改。
2. 先更新 `docs/api/openapi.json` 或 `packages/shared` 的 enum／型別。
3. PR 由受影響模組 owner＋G review。
4. 後端實作 → 前端跟進 → G 跑整合測試。
5. 禁止「先改後端，前端之後再說」的無聲變更。

---

## 13. 安全性與可觀測性

- Helmet、CORS 白名單、`ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`。
- 登入 rate limit：5 次／分鐘／IP；其他 API 100 次／分鐘／使用者。
- 每個 request 產生 `X-Request-Id`（若 client 有帶則沿用），寫入 structured log。
- Log 欄位：`requestId`、`method`、`path`、`status`、`durationMs`、`userId`、`role`；**不要**記 password、token、完整個資。
- 全域 exception filter 將 Prisma 已知錯誤（unique、foreign key）轉成穩定的 `code`，不要直接把 Prisma message 回給前端。
- 檔案下載（標籤 PDF）設定 `Content-Type`、`Content-Disposition`；錯誤仍回 JSON。

---

## 14. 範例：建立派送單

```http
POST /api/v1/dispatch-orders
Authorization: Bearer <token>
Idempotency-Key: 3f0a8a1e-8a0d-4f5b-9f6e-2c1d7b9a4e10
Content-Type: application/json

{
  "packageIds": ["uuid-1", "uuid-2"],
  "carrierId": "uuid-carrier",
  "fleetId": "uuid-fleet",
  "note": "夜間配送"
}
```

```http
HTTP/1.1 201 Created
Location: /api/v1/dispatch-orders/0199f0c2-...
```

```json
{
  "data": {
    "id": "0199f0c2-7f1e-7c3a-9a4e-2b8d6c1f0a11",
    "dispatchNo": "DSP-20261024-0007",
    "status": "ASSIGNED",
    "carrierId": "uuid-carrier",
    "fleetId": "uuid-fleet",
    "packageIds": ["uuid-1", "uuid-2"],
    "version": 1,
    "createdAt": "2026-10-24T08:15:30.000Z"
  }
}
```

重送同一個 `Idempotency-Key` 與相同 body → 回傳同一個 `201` response，不新增派送單。

---

## 15. 範例：確認交接

```http
POST /api/v1/dispatch-orders/0199f0c2-.../handover
Authorization: Bearer <token>
Idempotency-Key: 8b1c2d3e-4f5a-6b7c-8d9e-0f1a2b3c4d5e
Content-Type: application/json

{
  "receiverName": "王小明",
  "note": "外箱 2 件，無破損",
  "version": 3
}
```

```json
{
  "data": {
    "id": "0199f0c2-...",
    "status": "HANDED_OVER",
    "handedOverAt": "2026-10-24T09:30:00.000Z",
    "handover": {
      "receiverName": "王小明",
      "confirmedBy": "uuid-coordinator",
      "confirmedAt": "2026-10-24T09:30:00.000Z"
    },
    "version": 4
  }
}
```

失敗範例（已交接，且不是同一個冪等請求）：

```json
{
  "error": {
    "code": "HANDOVER_ALREADY_COMPLETED",
    "message": "Cargo handover has already been confirmed.",
    "details": { "dispatchOrderId": "0199f0c2-...", "status": "HANDED_OVER" },
    "requestId": "b7e2..."
  }
}
```

---

## 16. API Review Checklist

- [ ] URL 是資源導向、複數名詞、kebab-case。
- [ ] 狀態轉換用動作端點，沒有通用 `PATCH status`。
- [ ] 成功／錯誤 envelope 正確。
- [ ] 每個錯誤都有穩定 `code` 與合適 HTTP status。
- [ ] 列表有分頁、上限、白名單排序。
- [ ] 時間是 UTC ISO 字串。
- [ ] 有 `version` 的資源，更新有檢查。
- [ ] 有副作用的 POST 有冪等策略。
- [ ] RBAC 有測 403。
- [ ] Swagger 與 `openapi.json` 已更新。
- [ ] 沒有把 Prisma model 直接當 response（避免洩漏欄位）。
