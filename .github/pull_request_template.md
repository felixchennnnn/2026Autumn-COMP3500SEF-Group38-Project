## 變更內容

<!-- 一句話說明這個 PR 做了什麼 -->

## 對應用例 / Issue

- Closes #

## 測試方式

- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run test:rules`（需 Firestore emulator）
- [ ] 手動：`npm run emulators` + `npm run seed`

## 影響範圍

- [ ] Firestore rules / indexes
- [ ] Cloud Functions
- [ ] React web
- [ ] seed / docs
- [ ] 需要 G 部署或設定 Firebase 專案

## Checklist

- [ ] 有對應的測試（happy path + 失敗案例）
- [ ] 有 RBAC 檢查，且測過 403
- [ ] 有 audit log（若為 mutation）
- [ ] 交易內沒有外部 I/O
- [ ] 沒有提交 `.env`、service account、token、個資
- [ ] 若改 schema / rules，已更新 `docs/05` 或相關文件
- [ ] 已請至少一位 reviewer approve（作者不自行 merge）
