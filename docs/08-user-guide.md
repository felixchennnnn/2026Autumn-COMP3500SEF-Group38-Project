# 08 — WMS 系統使用手冊（User Guide）

> 對象：組員、Demo 觀眾、接手的開發者。  
> 版本：2026-10-31（React + Firebase 版）  
> 目前狀態：**主流程 UI 已接上**；Packer 揀貨／完成揀貨／打包／標籤列印、Coordinator 建立派送／分配／交接、Tracking 詳情與時間軸、Manager 真實統計可用。標籤 PDF 仍為瀏覽器列印版；完整流程已由 smoke test 驗證。

---

## 1. 系統簡介

WMS（Warehouse Management System，倉庫管理系統）包含四個角色：

| 角色 / Role | 中文 | English | 目前可用功能 |
| --- | --- | --- | --- |
| Packer | 揀貨員 | Packer | 登入、揀貨清單、開始／完成揀貨、打包、封箱、標籤列印 |
| Logistics Coordinator | 物流協調員 | Logistics Coordinator | 登入、PACKED 訂單、建立派送、分配承運商／車隊、確認交接、配送查詢 |
| Warehouse Manager | 倉庫經理 | Warehouse Manager | 登入、營運總覽（真實統計）、派送明細、新增追蹤事件、Firestore 資料檢視 |
| Warehouse Staff | 倉庫員工 | Warehouse Staff | 登入、配送查詢 |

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
npm run emulators     # terminal 1；需要 Java 21
npm run seed          # terminal 2；第一次或要重置資料時
npm run dev:web       # terminal 3
```

### 2.3 開啟

| 服務 | URL | 用途 |
| --- | --- | --- |
| Web App | <http://localhost:5173/> | 主要操作介面 |
| Firebase Emulator UI | <http://localhost:4000/> | 官方英文介面；看 Auth／Functions／Storage |
| 資料檢視（我們的 App） | <http://localhost:5173/admin/data> | Manager 專用；Firestore 中英資料檢視 |

> 本機 Demo 請用 `npm run dev:web`；production build 不會自動連 emulator。

---

## 3. 登入與語言切換

### 3.1 測試帳號

| 角色 | Email | Password |
| --- | --- | --- |
| Packer | `packer@wms.local` | `Dev@12345` |
| Coordinator | `coordinator@wms.local` | `Dev@12345` |
| Manager | `manager@wms.local` | `Dev@12345` |
| Staff | `staff@wms.local` | `Dev@12345` |

- Emulator 的 Google 登入按鈕可能不能用，請用登入頁下方的 **Email／Password** 表單。
- 真 Google 登入需要自己的 Firebase 專案與 OAuth 設定，見 `docs/06`。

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
6. 按 **前往打包 / Go to Packing** 進入打包頁。

### 4.1 打包與標籤

1. 在打包頁按 **建立包裝 / Create Package**（可填備註）。
2. 對 `OPEN` 包裝按 **加入品項 / Add Items**，輸入各品項要放入的數量；累計不可超過已揀數量。
3. 按 **封箱 / Seal**；封箱後不可再加入品項。
4. 對 `PACKED` 包裝按 **產生標籤 / Generate Label**，再按 **列印標籤 / Print Label** 開啟瀏覽器列印視窗。
5. 當所有已揀品項都封箱後，訂單狀態會自動變成 `PACKED`，Coordinator 即可建立派送。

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
6. 左側選單 → **派送單 / Dispatch Orders** 可查看全部派送單與狀態。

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
5. 按 **時間軸 / Timeline** 開啟詳情 drawer，可看包裝清單與完整配送事件時間軸。

> 這是精確查詢，不支援全文搜尋或模糊搜尋。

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
| 稽核紀錄 / Audit Logs | 動作、實體、操作角色 |

- 每頁有 **重新整理 / Refresh**
- 展開列可看子集合與 **原始 JSON / Raw JSON**
- 最多顯示 100 筆

### 7.3 官方 Emulator UI

- <http://localhost:4000/>
- 看 Authentication 測試帳號、Functions logs、Storage
- 官方 UI 是英文；需要中文可用 Edge／Chrome 右鍵翻譯

---

## 8. 完整流程 Demo（API Level）

目前 UI 尚未完成全部流程，但後端 callable 已可用。用 smoke test 展示完整流程：

```bash
# 需先啟動 emulators，並在另一個 terminal：
npm run test:smoke
```

它會依序執行：

1. Packer 開始揀貨
2. 完成揀貨（含短揀 `DAMAGED`）
3. 建立 package → 加入品項 → 封箱 → 產生標籤
4. Coordinator 建立派送單（Idempotency-Key 重送只回同一張）
5. 確認交接 → 庫存扣減 → 訂單 `DISPATCHED`
6. Tracking 查詢
7. 重複交接 → `HANDOVER_ALREADY_COMPLETED`

執行後資料會被改動；要重置：

```bash
npm run seed
```

---

## 9. 測試與重置

```bash
npm run typecheck
npm test
npm run test:rules      # 需 emulator
npm run test:smoke      # 需 emulator + seed
npm run seed            # 重置 demo 資料
```

- `test:rules`：Firestore rules 7 項測試
- `test:smoke`：完整 API 流程
- `seed`：重建 5 張訂單、5 個 package、2 張派送單與測試帳號

---

## 10. 目前限制（Important）

| 項目 | 狀態 |
| --- | --- |
| Packer 完成揀貨表單 | 已接 UI |
| Pack 頁（建立包裝／加入品項／封箱） | 已接 UI |
| 標籤 PDF 產生／Storage 上傳 | TODO；目前是瀏覽器列印版，`generateLabel` 暫回 `pdfPending: true` |
| Coordinator 建立派送 wizard | 已接 UI |
| 分配承運商／車隊 UI | 已接 UI |
| 確認交接 UI | 已接 UI |
| Tracking 詳情／時間軸 | 已接 UI；**Google Maps 尚未接（P1）** |
| Manager 營運統計 | 已接 Firestore count |
| Google 登入（emulator） | 不支援；請用 Email／Password |
| 真 Firebase 部署／Google OAuth | 需 G 照 `docs/06` 建專案 |
| E 的正式 inventory | 目前 `FirestoreInventoryPort` 是參考實作 |
| Offline PDA | MVP 不支援 |
| 生產環境安全 | App Check／rate limit／backup 尚未做 |

---

## 11. 常見問題

| 症狀 | 原因 | 解法 |
| --- | --- | --- |
| 登入後空白／401 | Emulator 未啟動 | 確認 `npm run emulators` 正在跑 |
| `auth/unauthorized-domain` | 真 Google 登入 domain 未授權 | Console → Auth → Authorized domains |
| `syncMyRole` permission denied | `allowedUsers/{email}` 不存在 | 跑 `npm run seed` |
| `/admin/data` 403 | 不是 Manager | 用 `manager@wms.local` 登入 |
| 頁面看不到新功能 | 瀏覽器 cache | Ctrl + F5 |
| Firestore emulator 啟動失敗 | Java 不是 21 | 安裝 JDK 21，設 `JAVA_HOME` |
| `socket hang up`／heap OOM | 殘留的 smoke／emulator Node 程序 | 關掉舊程序後重跑 |
| Port 5173／4000 被佔用 | 舊的 dev server／emulator | 關掉舊 terminal 或程序 |
| Emulator UI 不是中文 | 官方 UI 只有英文 | 用 `/admin/data` 或瀏覽器翻譯 |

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
