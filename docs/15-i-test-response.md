# Member I 回歸測試回覆（v1.05.1）

> 對應報告：`WMS_Regression_Test_Report_MemberI_v1.05.1.docx`
> 測試人員：Chan Yat Fung（Member I）
> 測試日期：2026-12-03
> 回覆日期：2026-12-03
> 回覆人：F.1 Chen Heung Kuen、E Chang Ruining、G Lai Ching Lam、A Liu Ya Tao

## 1. 處理摘要

| ID | Member I 判定 | 本次回覆 | 狀態 |
| :--- | :--- | :--- | :--- |
| UI-001 | 重現：空條件搜尋顯示 `VALIDATION_ERROR [400]` | 確認；前端改用 `functionErrorMessage`，並在空搜尋時顯示本地化提示 | Fixed |
| UI-002 | 重現：無效 Email 顯示 Firebase 原始錯誤 | 確認；登入頁把 `auth/invalid-email`、`auth/invalid-credential` 等映射為中英文提示 | Fixed |
| UI-003 | 重現：時間格式不一致 | 確認：Tracking 列表的「交接時間」顯示原始 ISO（`2026-10-30T05:00:00.000Z`）；已改用 `formatDateTime` | Fixed |
| OBS-001 | 重現：空格導致無結果 | 確認；搜尋輸入一律 trim；精確搜尋需求由 B 確認 | Fixed (UX) |
| OBS-002 | 重現：地圖停用；「未優先實作」 | 觀察成立，但分析修正：地圖 UI 已實作；失敗原因是 Google Maps API key／授權設定 | Open (config) |
| OBS-003 | Not Confirmed as Defect | 判定修正：backend 有 `PACKAGE_IN_ACTIVE_DISPATCH` 保護，但 UI 仍在已派送 package 顯示「作廢包裝」；屬 UI/UX 缺陷 | Fixed (UI) |

## 2. 程式修正

| 檔案 | 變更 |
| :--- | :--- |
| `frontend/src/features/tracking/TrackingPage.tsx` | 空搜尋先顯示本地化提示；搜尋值 trim；callable 錯誤改用 `functionErrorMessage`；交接時間改用 `formatDateTime` |
| `frontend/src/features/auth/LoginPage.tsx` | 新增 email 登入 Firebase error code 對照（invalid-email、invalid-credential、too-many-requests、user-disabled、network） |
| `frontend/src/features/fulfillment/PackPage.tsx` | 只有訂單狀態為 `PICKED`／`PACKED` 時才顯示「作廢包裝」；已派送／已交接的 package 不再提供入口 |
| `frontend/src/i18n/translations.ts` | 新增 `tracking.error.empty`、`login.error.invalidEmail`、`login.error.invalidCredentials`、`login.error.tooManyRequests` 中英文文案 |
| `tests/e2e/fulfillment.spec.ts` | 新增 invalid-email、dispatched-package void guard、空搜尋提示與空格 trim 的回歸測試 |

## 3. 驗證結果

| 項目 | 結果 |
| :--- | :--- |
| `npm run typecheck` | Pass |
| `npm test` | 72 / 72 pass |
| `npm run build` | Pass |
| `npm run test:e2e` | 17 / 17 pass |

新增／更新的 E2E：
- invalid email → 顯示 `Enter a valid email address.`，不再顯示 `Firebase: Error`。
- dispatched order（`ORD-20261030-0005`）→ 不再顯示 `Void Package`。
- tracking 空搜尋 → 顯示 `Enter at least a dispatch, order or tracking number.`；`"  DSP-20261030-0002  "` 可正常查到結果。

## 4. 待處理

### OBS-002 — 地圖
- Map UI（`TrackingMap`）已完成並部署；目前 tiles 未載入是 Google Maps JavaScript API key／授權（`ApiTargetBlockedMapError`）或 key 未設定。
- 由 G 檢查 GCP Maps JavaScript API、billing 與 key restrictions；修好後請 I 重測，並附 console error。

### UI-003 — 時間格式
- 已確認具體例子：Tracking 列表的「交接時間」顯示原始 ISO `2026-10-30T05:00:00.000Z`，其他頁面使用本地化格式。
- 已改用 `formatDateTime` 統一顯示；E2E 加入「不得出現 ISO 時間」的斷言。

## 5. 報告格式備註

- 截圖證據表只列 UI-001；請補 UI-002（image2）、OBS-003（image3／image4）caption；UI-003／OBS-001／OBS-002 如無截圖請標明。
- 標題 `v1.05` 與檔名 `v1.05.1` 請統一。
- Tester 請寫全名 Chan Yat Fung（Member I）；若檔案由 Chen Heung Kuen 協助整理，請註明並由 I 確認。
- 請補 browser／OS、build／commit、測試帳號、測試資料與 locale。

## 6. 重測安排

1. UI-001、UI-002、OBS-001、OBS-003：以本次 build／commit 重測。
2. OBS-002：G 完成 Google Maps API 設定後重測。
3. UI-003：待 I 補充具體頁面與格式後判定。

---

*本回覆與修正已記錄在本次 commit；測試指令與結果以上表為準。*
