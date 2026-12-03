# Google 登入與使用者開通

> **2026-12-03 分工對照（9 人）**：A = Liu Ya Tao（Team Leader + F.2）、B = Yim Pak Him（需求）、C = Liu Yizhen（架構）、D = LO Hong Chun（資料）、E = Chang Ruining（登入／庫存）、F = Chen Heung Keun（F.1 後端／訂單／追蹤）、G = Lai Ching Lam（GitHub／CI／部署）、H = Liu Yueyuan（測試用例）、I = Chan Yat Fung（Bug／回歸）。本文件原有的 E／F／G 是舊模組標籤；完整分配與邊界見 [`14-contribution-plan.md`](./14-contribution-plan.md)。

> 適用版本：2026-11-20（含 Manager「使用者開通」頁、客戶自助開通、`listAllowedUsers`／`upsertAllowedUser` callable）

## 1. 登入流程

```text
/login
  │ 使用 Google 登入（signInWithPopup）
  ▼
Firebase Auth（Google provider）
  │ 取得已驗證 email + uid
  ▼
AuthProvider → callable syncMyRole
  │ 1. allowedUsers/{email} 存在？
  │    ├─ 是：必須 active=true，依 roles[] 設定 claims
  │    └─ 否：email 已驗證 → 自助建立 CUSTOMER（selfProvisioned=true）
  │ 2. 設定 custom claims（role／roles／companyId）
  │ 3. 同步 users/{uid}
  ▼
依 role 導向首頁；停用／未驗證帳號顯示提示與重試／登出按鈕
```

重點：

- **身分以 Email 對應**：`allowedUsers` 的文件 ID 就是小寫 Email，因此 Google 帳號的 Email 必須與管理員填寫的完全一致。
- **角色存在 custom claims**：Firestore rules 與所有 callable 都以 `request.auth.token.role` 判斷權限。
- **客戶自助開通**：沒有 `allowedUsers` 記錄且 Email 已驗證時，`syncMyRole` 自動建立 `CUSTOMER`（`roles: ['CUSTOMER']`、`selfProvisioned: true`），並寫入 audit log。
- **公司／員工不可自助**：`COMPANY_ADMIN`、`COMPANY_STAFF`、`WAREHOUSE_*`、`PACKER`、`LOGISTICS_COORDINATOR` 只能由 Manager 在「使用者開通」指派。自助開通永遠只會是 `CUSTOMER`。
- **停用不可自助恢復**：`allowedUsers` 存在但 `active=false` 時回 `EMAIL_NOT_ALLOWED`，即使再登入也不會自動重建；必須由 Manager 重新啟用。
- **Email 未驗證**：沒有 `allowedUsers` 且 `email_verified != true` 時回 `EMAIL_NOT_VERIFIED`；Google 帳號的 Email 一律已驗證。

## 2. 本機 Emulator（課程 Demo）

Auth Emulator 支援**模擬 Google 登入**，不需要真實 OAuth Client：

1. `npm run emulators`、`npm run seed`、`npm run dev:web:emulator`。
2. 開 <http://localhost:5173/login>，按「使用 Google 登入」。
3. 彈出「Sign-in with Google.com」視窗 → **Add new account**。
4. Email 輸入 seed 帳號（例如 `manager@wms.local`），Display name 隨意 → **Sign in with Google.com**。
5. 彈窗關閉後會依角色導向首頁。
6. 若輸入不在 seed 名單的 Email（例如 `new.customer@gmail.com`），會自動開通為 `CUSTOMER` 並導向客戶頁 `/customer/shipments`。

| 建議帳號 | 說明 |
| --- | --- |
| `manager@wms.local` | 可示範 Google 登入＋使用者開通頁 |
| `coordinator@wms.local` | 派送作業 |
| `staff@wms.local` | 庫存作業 |
| `customer@wms.local` | 客戶包裹頁（依 email 對應訂單） |
| `multi@wms.local` | 登入後在頁首切換角色 |

> **Packer 注意**：seed 的揀貨單以 seed Packer 的 UID 指派。用模擬 Google 新建的帳號雖然同 Email，但 UID 不同，會看不到舊揀貨單。示範 Packer 請用登入頁下方的 Email／Password 表單（`packer@wms.local` / `Dev@12345`）。
>
> Emulator 的「新增帳號」只存在於本機 Auth emulator；重新啟動 emulator 後模擬帳號可能消失，重新新增即可。

## 3. 正式環境：啟用 Google Provider

這一步只能在 Firebase Console 完成（Firebase CLI 沒有啟用 provider 的指令）。

1. 開 <https://console.firebase.google.com/project/wms-phase1-prod/authentication/providers>。
2. **Sign-in method → Google → Enable**。
3. 選擇 **Project support email**（必填）→ **Save**。
4. 若提示設定 OAuth consent screen：
   - User type：**External**（課程專案通常用 Testing 即可）。
   - 填 App name、User support email、Developer contact email → Save。
   - 若狀態是 **Testing**，把要登入的 Google 帳號加入 **Test users**。
5. **Authentication → Settings → Authorized domains** 需包含：
   - `localhost`
   - `wms-phase1-prod.firebaseapp.com`
   - `wms-phase1-prod.web.app`
6. 不需要重新部署前端；provider 設定在 Firebase 後端即時生效。

驗證：

```bash
curl -s -X POST \
  "https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=AIzaSyBiZbN2K8DexZ0yg4w8fhlCBrnr-mV02Mw" \
  -H "Content-Type: application/json" \
  -d '{"providerId":"google.com","continueUri":"https://wms-phase1-prod.web.app/","authFlowType":"CODE_FLOW"}'
```

- 啟用成功：回傳含 `authUri` 的 JSON。
- 未啟用：`OPERATION_NOT_ALLOWED : The identity provider configuration is not found.`

> 2026-11-20 檢查時正式專案尚未啟用；請以 Console 顯示為準。

## 4. 正式環境：部署本次變更

本次新增的 2 支 callable 與 Manager 頁面已於 **2026-11-20 部署**（共 39 支 Functions），並以 `manager@wms.local` 驗證 `/manager/allowed-users` 可載入（7 筆）。若日後修改程式，重新部署指令為：

```bash
npm run deploy:dev
```

### 客戶自助開通（不需 Manager）

- 客戶在登入頁直接按「使用 Google 登入」；第一次登入且 Email 已驗證時，`syncMyRole` 會自動建立 `CUSTOMER` 帳號。
- 不需要事先在 `allowedUsers` 新增；Manager 的「使用者開通」頁會顯示該客戶，並標示 **自助開通 / Self-service**。
- 客戶只能透過 `listMyShipments` 看到 `customerEmail`／`customerUid` 屬於自己的訂單；沒有內部 collection 讀取權限。
- Manager 可之後把自助客戶改成其他角色（例如公司角色需一併填 `companyId`）或停用；停用後該 Email 不能再自助開通，必須由 Manager 重新啟用。

### Manager 開通公司／員工帳號

部署後：

1. 用 Email／Password 登入 `manager@wms.local`（密碼 `Dev@12345`）。
2. 左側選單 → **使用者開通**（`/manager/allowed-users`）。
3. 按 **新增使用者**：
   - **Email**：對方的 Google 帳號 Email（例如你的 Gmail）。
   - **名稱**：顯示名稱。
   - **角色**：可多選；第一個角色是預設角色。
   - **公司代號**：只有選 `COMPANY_ADMIN`／`COMPANY_STAFF` 時必填（需存在於 `companies`）。
   - **允許登入**：保持開啟。
4. 儲存後，對方在登入頁按「使用 Google 登入」，選擇該 Google 帳號即可進入。
5. 需要停權時，編輯該使用者關閉「允許登入」：系統會清除 custom claims、停用 Auth 帳號並撤銷 refresh token。

> 管理員不能停用自己，也不能移除自己的 `WAREHOUSE_MANAGER` 角色（伺服器會回 `VALIDATION_ERROR`）。

### 手動建立（不經 UI）

若只想用 Console 建一筆資料，`allowedUsers/{email}` 文件欄位如下（Email 需小寫）：

```json
{
  "email": "someone@gmail.com",
  "name": "Someone",
  "role": "WAREHOUSE_STAFF",
  "roles": ["WAREHOUSE_STAFF"],
  "active": true
}
```

公司角色另加 `companyId`（例如 `MU_CLOTHING`）與 `companyName`。沒有 Auth 帳號時只需這份文件；下次 Google 登入會由 `syncMyRole` 補 claims 與 `users/{uid}`。

> 客戶不需要手動建立：第一次以已驗證的 Google 帳號登入時會自動寫入 `allowedUsers`（`roles: ["CUSTOMER"]`、`selfProvisioned: true`）。

## 5. 資料與 callable

| 項目 | 內容 |
| --- | --- |
| `allowedUsers/{email}` | `email`、`name`、`role`（legacy 預設角色）、`roles[]`、`active`、`selfProvisioned`（客戶自助建立）、`companyId`／`companyName`（公司角色）、`createdAt`／`updatedAt`／`createdBy` |
| `users/{uid}` | 登入後同步的 mirror；含 `email`、`name`、`role`、`roles`、`active`、公司欄位 |
| custom claims | `role`（目前角色）、`roles[]`、`companyId`、`companyName` |
| `listAllowedUsers` | Manager 專用；回傳最多 500 筆，依 Email 排序 |
| `upsertAllowedUser` | Manager 專用；新增／更新；同步現有 Auth claims 與 `users/{uid}`；寫入 `auditLogs`（`ALLOWED_USER_CREATED`／`ALLOWED_USER_UPDATED`） |
| `syncMyRole` 自助開通 | 無 `allowedUsers` 且 Email 已驗證時建立 CUSTOMER；寫入 `auditLogs`（`ALLOWED_USER_SELF_PROVISIONED`） |
| `syncMyRole` | 每次登入／重新整理時依 Email 重算角色；未開通回 `EMAIL_NOT_ALLOWED` |

安全設計：

- `allowedUsers` 在 Firestore rules 是 `read, write: if false`，只能經 Admin SDK（callable）操作。
- 停用會將 custom claims 清空、`disabled: true`、`revokeRefreshTokens`；目前持有 ID token 的使用者最多在 token 到期（約 1 小時）前仍可能通過 rules，之後必須重新登入且會被拒絕。
- 角色變更後，對方重新整理或重新登入即取得新 claims；Manager 也可請對方按登入頁的「重試」。

## 6. 疑難排解

| 症狀 | 原因／處理 |
| --- | --- |
| `auth/operation-not-allowed` 或「Google 登入尚未啟用」 | Console → Authentication → Sign-in method → 啟用 Google provider |
| `auth/unauthorized-domain` | Authentication → Settings → Authorized domains 加入目前網域 |
| 登入後顯示「此帳號目前無法登入」 | `allowedUsers` 存在但 `active=false`（已停用）；Manager 到「使用者開通」重新啟用。停用帳號不能自助恢復 |
| 顯示「Email 尚未驗證」 | 沒有 `allowedUsers` 且 Email 未驗證；客戶請改用 Google 登入或先完成驗證 |
| 新 Google 帳號登入後直接到客戶頁 | 這是預期的客戶自助開通（CUSTOMER）；公司／員工帳號須先由 Manager 在「使用者開通」指派角色 |
| 公司員工用 Google 登入後變成 CUSTOMER | 該 Email 尚未由 Manager 開通；Manager 新增該 Email 並指派 COMPANY_ADMIN／COMPANY_STAFF＋companyId 後重新登入 |
| 顯示「尚未指派角色」 | `allowedUsers` 的 `roles[]` 為空或格式錯誤；重新指派角色 |
| 彈出視窗被瀏覽器封鎖 | 允許此網站彈出視窗；或改用 Email／Password 登入 |
| Emulator 彈窗沒有帳號 | 按 **Add new account** 建立模擬帳號；輸入 seed Email |
| 用 Google 登入 Packer 後看不到揀貨單 | Google 建立的是新 UID，舊揀貨單綁在 seed UID；改用 Email／Password 登入 Packer |
| 停用後對方仍能操作 | 等待 token 到期或對方重新整理；系統已撤銷 refresh token，最長約 1 小時 |
| `auth/account-exists-with-different-credential` | 同一 Email 已用其他方式建立 Auth 帳號；改用該方式登入 |
