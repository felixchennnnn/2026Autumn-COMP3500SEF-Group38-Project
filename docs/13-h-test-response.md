# H 測試包回應與修復記錄

> **2026-12-03 分工對照（9 人）**：A = Liu Ya Tao（Team Leader + F.2）、B = Yim Pak Him（需求）、C = Liu Yizhen（架構）、D = LO Hong Chun（資料）、E = Chang Ruining（登入／庫存）、F = Chen Heung Keun（F.1 後端／訂單／追蹤）、G = Lai Ching Lam（GitHub／CI／部署）、H = Liu Yueyuan（測試用例）、I = Chan Yat Fung（Bug／回歸）。本文件原有的 E／F／G 是舊模組標籤；完整分配與邊界見 [`14-contribution-plan.md`](./14-contribution-plan.md)。

> 對應測試包：`Member_H_Testing_Package`（Liu Yueyuan，2026-11-30，<https://wms-phase1-prod.web.app>）
> 結果：18 項核心用例，16 通過、2 失敗（H-09、H-14）。本文件記錄根因、程式修復、正式環境處置與建議回覆。

## 1. 失敗摘要

| 編號 | 帳號 | 現象 | 判定 |
| --- | --- | --- | --- |
| H-09 | `packer@wms.local` | 前台身分與 Manager「使用者開通」頁均顯示 **Company Staff**，與帳號表記載的 Packer 不符 | 失敗：正式環境資料被改為 `COMPANY_STAFF` |
| H-14 | `packer@wms.local` | 建立有效最小訂單回 `INVALID_STATE [400]`，清除錯誤後以相同輸入重試仍失敗 | 失敗：系統中沒有啟用中的 `PACKER`，`createCompanyOrder` 回 `NO_PACKER_AVAILABLE` |

## 2. 根因

兩項失敗來自同一個資料問題：

- 正式環境 `allowedUsers/packer@wms.local` 的角色被改為 `COMPANY_STAFF`（含 `companyId: MU_CLOTHING`）。
  因此該帳號可以進入公司後台（H-14 截圖中的 Create Company Order 對話框），但系統內已沒有啟用中的 `PACKER`。
- **H-09 不是顯示錯誤**：頁首身分與 Manager 頁都讀同一份角色資料，如實顯示 `COMPANY_STAFF`。
- **H-14 的連鎖效應**：`createCompanyOrder` 會為新訂單自動建立揀貨單並指派給啟用中的 Packer
  （`backend/src/modules/company/company-orders.functions.ts`）。找不到符合 `role == PACKER && active == true`
  的使用者時，拋出 `INVALID_STATE { reason: 'NO_PACKER_AVAILABLE' }`。Firebase callable 將
  `failed-precondition` 映射為 HTTP 400；舊前端只顯示 `error.message`，所以畫面只有 `INVALID_STATE [400]`。
  由於是資料問題，重試必然失敗。
- 原始碼與 seed 均定義 `packer@wms.local` 為 `PACKER`（`database/seed/seed.ts`、`docs/07-f-implementation-status.md`、
  `docs/08-user-guide.md`），因此判定為**非有意變更**，應還原。

## 3. 本次程式修復

| 檔案 | 變更 |
| --- | --- |
| `backend/src/modules/auth/sync-role.functions.ts` | `syncMyRole` 以 `allowedUsers` 為唯一事實來源，重新寫入 custom claims 的 `role`／`roles`（先前只更新 `companyId`，可能殘留舊 claim，導致角色變更不同步） |
| `backend/src/modules/auth/allowed-users.functions.ts` | 新增保護：不可移除或停用**最後一個啟用中的 PACKER**，回 `VALIDATION_ERROR { reason: 'LAST_PACKER_ROLE' }`，避免再次把倉庫鎖死 |
| `backend/src/shared/roles.ts` | 抽出 `wouldRemoveLastActivePacker` 判斷，供 callable 與單元測試使用 |
| `frontend/src/features/admin/AllowedUsersPage.tsx` | 名單中沒有啟用中的 Packer 時顯示黃色警告；錯誤訊息改為可讀文字 |
| `frontend/src/lib/function-errors.ts` | 新增 callable 錯誤對照：優先顯示 `details.reason`，其次 `details.code`，最後才用原始訊息 |
| `frontend/src/features/company/CompanyOrdersPage.tsx` | 建立／取消訂單改用可讀錯誤訊息；`NO_PACKER_AVAILABLE` 會提示「請先由經理開通 Packer 帳號」 |
| `frontend/src/i18n/translations.ts` | 新增上述錯誤與警告的中英文文案 |
| `backend/scripts/repair-packer.ts`、`package.json` | 一次性修復腳本：把 `packer@wms.local` 還原為 `PACKER`（Auth claims、`allowedUsers`、`users` 單一帳號） |
| `tests/integration/smoke.ts` | 新增回歸測試：① 最後一個 Packer 不可降級；② 公司建立有效訂單 → 保留庫存 + 建立指派給 Packer 的揀貨單；③ 冪等重放不重複保留 |
| `backend/src/shared/roles.spec.ts` | `wouldRemoveLastActivePacker` 單元測試 |

## 4. 正式環境處置（必須執行，否則 H-09／H-14 於線上仍會重現）

1. **修復 `packer@wms.local` 資料**（二選一）
   - 以 `manager@wms.local` 登入 → **使用者開通** → 編輯 `packer@wms.local`：角色只保留
     **Packer（揀貨員）**、清空公司代號 → 儲存。
   - 或執行（需 ADC／`GOOGLE_APPLICATION_CREDENTIALS`）：
     ```bash
     npm run repair:packer:real
     ```
     腳本只修改該帳號，會同步 Auth custom claims、`allowedUsers`、`users` 並寫入 `auditLogs`；
     完成後請該帳號重新登入或等待 token refresh。
2. **重新部署** Functions 與 Hosting：
   ```bash
   npm run deploy:dev
   ```
3. **回歸**：請 H 以原輸入重測 H-09、H-14（H-14 建議沿用 `QA-20261130-01 course testing, 1 unit, DO NOT FULFIL.`）。

## 5. 本機驗證

```bash
npm run typecheck          # shared / functions / web
npm run test               # functions 單元測試（含 roles.spec.ts）
npm run test:rules         # Firestore rules
npm run test:smoke         # 需先 npm run emulators + npm run seed
npm run test:e2e           # emulators:exec + seed + Playwright
```

## 6. 建議回覆 H 的「修復確認」欄位文字

- **H-09**：已確認非有意變更。`packer@wms.local` 於正式環境被誤設為 Company Staff；已還原為 Packer
  （移除公司欄位），並新增「不可移除／停用最後一個啟用中 Packer」保護與 Manager 頁警告。修復版本：（部署後填 commit／日期），
  確認結果：待複測通過。
- **H-14**：根因與 H-09 同源：系統無啟用中的 Packer，`createCompanyOrder` 回 `NO_PACKER_AVAILABLE`
  （HTTP 400；舊前端僅顯示 `INVALID_STATE [400]`）。還原 Packer 後已用相同輸入驗證可成功建立訂單、
  保留庫存並建立揀貨單；前端錯誤訊息亦已改為可讀提示。修復版本：（部署後填 commit／日期），確認結果：待複測通過。
