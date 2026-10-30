# 08 — WMS 系統使用手冊（User Guide）

> 對象：組員、Demo 觀眾、接手的開發者。  
> 版本：2026-10-30（React + Firebase 版）  
> 目前狀態：**M0 骨架完成**；Packer 揀貨清單、Coordinator 待派送訂單、Tracking 查詢、Manager 資料檢視可用；Pack／Dispatch／Handover 的 UI 仍是 placeholder。後端 callable 已完成並通過 smoke test。

---

## 1. 系統簡介

WMS（Warehouse Management System，倉庫管理系統）包含四個角色：

| 角色 / Role | 中文 | English | 目前可用功能 |
| --- | --- | --- | --- |
| Packer | 揀貨員 | Packer | 登入、查看自己的揀貨清單、開始揀貨 |
| Logistics Coordinator | 物流協調員 | Logistics Coordinator | 登入、查看 PACKED 訂單、配送查詢 |
| Warehouse Manager | 倉庫經理 | Warehouse Manager | 登入、營運總覽（placeholder）、Firestore 資料檢視 |
| Warehouse Staff | 倉庫員工 | Warehouse Staff | 登入、配送查詢 |

> 完整的「揀貨 → 打包 → 標籤 → 建立派送 → 分配 → 交接 → 查詢」流程已由後端 callable 與 `tests/integration/smoke.ts` 驗證；部分 UI 尚未接上，見 §8。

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
5. 重新整理頁面，狀態會保留。

> 「完成揀貨」的逐行輸入表單尚未接上；目前需要透過 API smoke test 或下一階段的 UI 完成。

---

## 5. Coordinator 使用流程（已實作部分）

1. 用 `coordinator@wms.local` / `Dev@12345` 登入。
2. 左側選單 → **待派送訂單 / Orders to Dispatch**。
3. 看到 `PACKED` 訂單，例如：
   - `ORD-20261030-0003`
   - 客戶 `Customer C`
   - 狀態 `已打包 / Packed`
4. **派送單 / Dispatch Orders** 目前是 placeholder；建立派送、分配承運商／車隊、交接的 UI 會在 M4／M5 接上。
5. 可以先用 **配送查詢 / Delivery Tracking** 查已存在的派送單。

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

> 這是精確查詢，不支援全文搜尋或模糊搜尋。

---

## 7. Manager 使用流程

### 7.1 營運總覽

- 左側選單 → **營運總覽 / Operations Overview**
- 目前是 placeholder，數字為 0；M7 會接真實統計。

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
| Packer 完成揀貨表單 | 未接 UI；API 已完成 |
| Pack 頁（建立包裝／加入品項／封箱） | Placeholder；API 已完成 |
| 標籤 PDF 產生／Storage 上傳 | TODO；`generateLabel` 暫回 `pdfPending: true` |
| Coordinator 建立派送 wizard | Placeholder；API 已完成 |
| 分配承運商／車隊 UI | Placeholder；API 已完成 |
| 確認交接 UI | Placeholder；API 已完成 |
| Tracking 詳情／時間軸／Google Maps | 尚未接；目前只有搜尋結果表 |
| Manager 營運統計 | Placeholder |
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
