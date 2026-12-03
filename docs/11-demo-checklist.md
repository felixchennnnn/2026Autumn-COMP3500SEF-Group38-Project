# 11 — 課程 Demo 操作清單（本機 Firebase Emulator）

> **2026-12-03 分工對照（9 人）**：A = Liu Ya Tao（Team Leader + F.2）、B = Yim Pak Him（需求）、C = Liu Yizhen（架構）、D = LO Hong Chun（資料）、E = Chang Ruining（登入／庫存）、F = Chen Heung Keun（F.1 後端／訂單／追蹤）、G = Lai Ching Lam（GitHub／CI／部署）、H = Liu Yueyuan（測試用例）、I = Chan Yat Fung（Bug／回歸）。本文件原有的 E／F／G 是舊模組標籤；完整分配與邊界見 [`14-contribution-plan.md`](./14-contribution-plan.md)。

> 模式：本機 Emulator（完全免費，不需要 Blaze／信用卡）。  
> 功能：登入、揀貨（含草稿）、打包、PDF 標籤（含 dispatchNo／目的地）、派送、交接、追蹤、庫存收貨／上架／盤點／調整、SKU／庫位主檔、reservation 建立／釋放／對帳、取消／作廢／部分退貨。  
> 適用：課堂展示、錄影、組員驗收。

---

## 0. Demo 前 5 分鐘準備

開三個 terminal：

```bash
cd "C:\Users\HUGO\Downloads\WMS-Phase1"

# Terminal 1
npm run emulators

# Terminal 2（等 emulator ready 後）
npm run seed

# Terminal 3
npm run dev:web:emulator
```

開啟：

| 服務 | URL |
| --- | --- |
| WMS | <http://localhost:5173> |
| Emulator UI（可選） | <http://localhost:4000> |

確認：

- [ ] `5173` 可開
- [ ] Emulator UI 的 Auth 有四個帳號
- [ ] Firestore 有 `orders`／`pickLists`／`packages`／`inventory`／`skus`／`locations`

> 若畫面怪怪的：`Ctrl + F5`，或再跑一次 `npm run seed`。

---

## 1. 測試帳號（密碼都是 `Dev@12345`）

| 角色 | Email |
| --- | --- |
| Packer | `packer@wms.local` |
| Coordinator | `coordinator@wms.local` |
| Staff | `staff@wms.local` |
| Manager | `manager@wms.local` |

登入頁下方有 **本機 Emulator 測試帳號**，直接按 **以測試帳號登入** 即可（預設 Packer）。

**Google 登入（可選展示）**：按「使用 Google 登入」→ 彈窗按 **Add new account** → 輸入 `manager@wms.local`（或上表其他 Email）→ **Sign in with Google.com**。這是 Auth Emulator 的模擬 Google，不需要真實 Google 帳號；輸入全新 Email 會自動開通為客戶（CUSTOMER）。Packer 的舊揀貨單綁 seed UID，示範 Packer 請用 Email／Password。

---

## 2. Demo 流程（約 6–8 分鐘）

### ① Packer：揀貨（1.5 分鐘）

1. 用 `packer@wms.local` 登入。
2. 左側 **我的揀貨清單** → `PL-20261030-0001`（訂單 `ORD-20261030-0001`）。
3. 按 **開始揀貨**。
4. 可先按 **儲存草稿**，關閉再開會自動載入；再按 **完成揀貨**：
   - `SKU-001_LOC-A1`：3
   - `SKU-001_LOC-A2`：2
   - `SKU-002_LOC-B1`：2，短揀 1，原因選 **損壞**
5. 送出後訂單變 `PICKED`，按 **前往打包**。

**講點**：短揀必須填原因；後端會驗證 `pickedQty + shortQty = requiredQty`。

### ② Packer：打包與 PDF 標籤（1.5 分鐘）

1. **建立包裝**（可填備註）。
2. **加入品項**：
   - `SKU-001`：5
   - `SKU-002`：2
3. **封箱**。
4. **產生標籤** → 在彈窗按 **下載 PDF**。
   - 這是後端 PDFKit 產生的 A6 PDF，含 Code128 條碼與 QR。
   - 也可按 **列印標籤** 使用瀏覽器列印備份。
5. 訂單狀態變成 `PACKED`。

**講點**：PDF 存在 Storage emulator 的 `labels/{packageNo}.pdf`；重印會累加 `reprintCount`。

### ③ Coordinator：派送與交接（2 分鐘）

1. 登出 → `coordinator@wms.local`。
2. 左側 **待派送訂單** → 選 `ORD-20261030-0003` → **建立派送**。
3. 勾選全部 LABELED 包裝，選承運商 `CAR-01`、車隊 `FLT-01`，按送出。
4. 進入派送明細 → **分配承運商／車隊**（若建立時已選可略）。
5. 填收貨人 → **確認交接**。
   - 系統在同一個 transaction 驗證 reservation、扣 onHand 與庫位。

**講點**：重送同一個 Idempotency-Key 不會產生第二張派送單；重複交接會回 `HANDOVER_ALREADY_COMPLETED`。

### ④ 所有人：配送查詢（1 分鐘）

1. 左側 **配送查詢**。
2. 輸入 `DSP-20261030-0002` 或 `TRK-0002` → **查詢**。
3. 按 **時間軸**：
   - 看包裝清單
   - 看 `IN_TRANSIT` 事件（Taipei Hub）
   - 地圖若未設 key 會顯示提示（這是預期行為）

### ⑤ Staff：收貨 → 上架 → 盤點（1.5 分鐘）

1. 登出 → `staff@wms.local`，首頁是 **庫存作業**。
2. **入庫收貨**：SKU `SKU-003`、數量 `4`、供應商隨意 → 送出。
3. **上架**：選剛建立的收貨單、數量 `4`、目標庫位 `LOC-C1` → 送出。
4. **盤點**：SKU `SKU-003`、庫位 `LOC-C1`、實盤 `33` → 送出（PENDING）。

### ⑥ Manager：審批與調整（1.5 分鐘）

1. 登出 → `manager@wms.local`。
2. **庫存作業** → **盤點** 頁籤：
   - 對剛剛的盤點單按 **核准**（庫存減 1）。
   - 或按 **駁回**（必須填原因）。
3. **庫存調整**：SKU `SKU-003`、數量 `+2`、原因 `FOUND`、庫位 `LOC-C1` → 送出。
4. **庫存總覽** 看 onHand／reserved／available。
5. **營運總覽** 看統計；**資料檢視** 看 Firestore 與 audit log。

**講點**：盤點只建立 PENDING，Manager 核准才動庫存；收貨與調整都有冪等單號。

### ⑦ Manager：主檔／保留／例外（可選，2 分鐘）

1. **主檔管理**：新增 `SKU-DEMO`、`LOC-DEMO`，或編輯既有 SKU 的 barcode／安全庫存。
2. **庫存作業 → 保留作業**：選 `ORD-20261030-0006` → **建立保留**（SKU-003 保留 2）；再按 **釋放保留**。
3. **派送單列表**：用狀態／車隊／建立日期篩選，按 **載入更多** 或 **清除篩選**。
4. **標籤檢視**：搜尋 `PKG-20261030-0001`，看重印次數與列印時間；按 **開啟 PDF** 可看到含 dispatchNo／目的地的標籤。
5. **派送單** → `DSP-20261030-0001` → **取消派送單**（填原因）；訂單 `ORD-20261030-0004` 回到 `PACKED`。
6. 對 `ORD-20261030-0003` 的 `PKG-20261030-0001` 按 **作廢包裝**（Packer 角色），或對已交接的派送單做 **部分退貨**，再退剩餘數量（Manager）。

**講點**：例外流程都是補償交易，會同步更新訂單狀態、package lock、庫存與 audit log。

### ⑧ Manager：使用者開通與 Google 登入（可選，1 分鐘）

1. **客戶自助開通**：在登入頁按 **使用 Google 登入** → **Add new account** → 輸入一個全新 Email（例如 `demo.customer@wms.local`）→ 會自動成為 CUSTOMER 並進入「我的包裹」。
2. 登出 → 用 `manager@wms.local` 登入 → 左側 **使用者開通**：該客戶已出現並標示 **自助開通**。
3. 按 **新增使用者**，Email 填 `demo.staff@wms.local`，角色選 `WAREHOUSE_STAFF` → 儲存。
4. 登出 → **使用 Google 登入** → **Add new account** → 輸入 `demo.staff@wms.local` → 進入 Staff 首頁（公司／員工角色必須由 Manager 開通）。
5. 回到 Manager 編輯該 Staff → 關閉 **允許登入** → 對方再登入會被拒絕。

**講點**：客戶用已驗證 Google Email 自助成為 CUSTOMER，只能看自己的包裹；公司／員工角色不會自動指派。`allowedUsers` 以 Email 對應 Google 身分，Manager 不需改 Firestore；停用會清 claims、停用 Auth 帳號並撤銷 refresh token，且不能自助恢復。

---

## 3. 如果時間不夠（3 分鐘版）

1. Packer：登入 → 看到揀貨清單 → 直接進打包頁 → 產生 PDF 標籤 → 下載。
2. Coordinator：`ORD-20261030-0003` → 建立派送 → 交接。
3. 配送查詢：`TRK-0002` → 時間軸。
4. Manager：庫存總覽 → 核准 seed 的 `CC-20261030-0001`。

---

## 4. 重置 Demo 資料

```bash
cd "C:\Users\HUGO\Downloads\WMS-Phase1"
npm run seed
```

然後瀏覽器 **Ctrl + F5**。

Seed 會重建：

- 4 個測試帳號
- 6 張訂單（含 `ORD-20261030-0006` 可示範保留／取消揀貨）
- 2 張揀貨單、3 個 SKU／7 個庫位主檔
- 5 個 package、2 張派送單（LABELED package 會產生實際 Storage PDF）
- 庫存／庫位／reservation
- 示範收貨 `INB-20261030-0001`、待審批盤點 `CC-20261030-0001`

---

## 5. 常見問題

| 症狀 | 解法 |
| --- | --- |
| 登入失敗／空白 | 確認 `npm run emulators` 還在跑；重跑 `npm run seed` |
| 沒有揀貨清單 | 用 `packer@wms.local`；確認 seed 已跑完 |
| 標籤下載失敗 | 確認 emulator 有啟動 Storage（`--only ...,storage`） |
| PDF 中文變方塊 | 預設字型只有 Latin；Demo 資料是英文客戶名，不影響 |
| 地圖不顯示 | 未設 `VITE_GOOGLE_MAPS_API_KEY`；時間軸仍可用，這是預期 |
| 5173 被佔用 | 關掉舊的 Vite，或 `npm run dev:web:emulator -- --port 5174` |
| 資料被改亂 | `npm run seed` → `Ctrl + F5` |
| 正式站看不到新資料／主檔 | 27 支 Functions 與 `seed:real` 已完成；請 Ctrl + F5，或確認不是連到舊快取 |

---

## 6. 一句話開場

> 「這是一套以 Firebase 為核心的 WMS，把收貨、揀貨、打包標籤、派送、交接與追蹤串成一條可稽核的流程；所有寫入都走 Cloud Functions，前端不能直接改資料。今天用本機 Emulator 展示，不需要任何雲端費用。」
