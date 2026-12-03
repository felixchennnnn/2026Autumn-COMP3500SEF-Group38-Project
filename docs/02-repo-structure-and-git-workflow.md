# 02 — GitHub 建倉、目錄結構與分支策略

> **2026-12-03 分工對照（9 人）**：A = Liu Ya Tao（Team Leader + F.2）、B = Yim Pak Him（需求）、C = Liu Yizhen（架構）、D = LO Hong Chun（資料）、E = Chang Ruining（登入／庫存）、F = Chen Heung Keun（F.1 後端／訂單／追蹤）、G = Lai Ching Lam（GitHub／CI／部署）、H = Liu Yueyuan（測試用例）、I = Chan Yat Fung（Bug／回歸）。本文件原有的 E／F／G 是舊模組標籤；完整分配與邊界見 [`14-contribution-plan.md`](./14-contribution-plan.md)。

> ⚠️ **部分歷史文件（2026-10-24）**：GitHub Flow、分支命名、Conventional Commits 與 PR 規範仍然適用；但目錄結構已改為 npm workspaces（`shared`、`backend`、`frontend`），NestJS 的 `apps/api` 路徑已不存在。現行結構見 [`README.md`](../README.md)。

> **現行結構（2026-12-03）**：`.github/`、`backend/`、`database/`、`docs/`、`frontend/`、`shared/`、`tests/`，根目錄為 `README.md`。下方 NestJS／Prisma／pnpm 樹狀圖只作歷史參考。

| 項目 | 內容 |
| --- | --- |
| 階段 | Phase 1 — 需求奠基 |
| 主要負責人 | G（GitHub 整合與模組聯調） |
| 適用對象 | E、F、G |
| 最後更新 | 2026-10-24 |

> **2026-10-30 更新（2026-12-03 重構）**：repo 已改為 `frontend/`、`backend/`、`shared/`、`database/seed/`、`tests/`；CI／部署與 Firebase 專案設定見 [`06-g-setup-checklist.md`](./06-g-setup-checklist.md)。本文件的 `apps/api`／Prisma／Docker 結構只作歷史參考。

---

## 1. 決策摘要

| 決策 | 選擇 | 理由 |
| --- | --- | --- |
| Repo 形式 | **Monorepo（pnpm workspaces）** | 3 人共用型別、一個 CI、一個 PR 流程，整合成本最低 |
| 分支策略 | **GitHub Flow**（`main` + 短命 feature branch） | 沒有長期 `develop`／`release` 分支的合併稅；每個 PR 都可 Demo |
| 合併方式 | **Squash merge** | `main` 歷史線性、每個 PR 一個 commit，回滾容易 |
| 版本標記 | Git tag（`phase-1`、`demo-2026-10-30`、`v1.0.0`） | 對應課程里程碑與 Report |
| 保護 `main` | PR + 1 approval + CI 綠燈 | 避免直接 push 造成整合災難 |
| Commit 格式 | Conventional Commits | 自動分類、Release notes、Logbook 好寫 |

> **給 G 的一句話**：先把 repo、保護規則、CI、PR 模板建好，再讓 E／F 開分支。不要讓大家在 `main` 上「先求有」。

---

## 2. 為什麼用 Monorepo

```text
wms/
├─ apps/api      # NestJS 後端
├─ apps/web      # React 前端
├─ packages/shared  # 共用 enum / 型別 / API 契約
└─ infra         # Docker Compose / 腳本
```

- E 的登入角色 enum、F 的派送狀態 enum 可以放在 `packages/shared`，前端與後端同時 import，不會各寫一份。
- 一個 PR 可以同時改 API、前端與 migration，CI 一次驗證，適合「垂直切片」開發。
- 只有一個 `pnpm-lock.yaml`、一個 ESLint/Prettier/TS 設定，減少版本不一致。
- 對 3 人團隊，polyrepo（前後端各一個 repo）會多出：跨 repo 版本協調、兩個 CI、兩個 PR、contract 同步。這些都是不必要的摩擦。

**代價**：CI 需要做 path filter／只跑受影響的 app；Phase 1 先用最簡單的「全部跑」，專案變大再優化。

---

## 3. 分支策略：GitHub Flow

```text
main   ●────────●────────────●──────────●────────▶  (protected, always green)
        \      / \          / \        /
         ●────●   ●────────●   ●──────●
       feat/...  fix/...      chore/...
```

### 3.1 分支角色

| 分支 | 用途 | 規則 |
| --- | --- | --- |
| `main` | 唯一長期分支，隨時可 Demo | 禁止直接 push；只能透過 PR；CI 必須綠；1 approval |
| `feat/<scope>-<desc>` | 新功能 | 從 `main` 開；生命週期 ≤ 3 天；PR 回 `main` |
| `fix/<scope>-<desc>` | 修 bug | 同上；PR 描述要寫重現步驟 |
| `docs/<desc>` | 文件／README | 可小 PR；不影響程式也還是要 review |
| `chore/<scope>-<desc>` | 工具、CI、依賴 | 不要把功能偷渡進來 |
| `test/<scope>-<desc>` | 補測試 | 可與功能 PR 合併，也可獨立 |
| `refactor/<scope>-<desc>` | 重構 | 行為不變；需說明為何現在做 |
| `hotfix/<desc>` | Demo 前急修 | 從 `main` 開，最小變更，當天 review／merge，合併後補測試 |

### 3.2 命名規則

```text
<type>/<scope>-<short-kebab-desc>
```

`scope` 建議用模組代碼：

`auth`、`inventory`、`orders`、`fulfillment`、`dispatch`、`tracking`、`web`、`api`、`infra`、`shared`、`docs`、`ci`

範例：

```text
feat/auth-jwt-login
feat/inventory-stock-adjustment
feat/orders-pick-list
feat/fulfillment-pack-label
feat/dispatch-create-order
feat/dispatch-handover
feat/tracking-query
fix/dispatch-version-conflict
chore/ci-pnpm-cache
docs/phase1-readme
```

**不要**：`test`、`my-branch`、`update`、`final`、`final2`、`fff`。

### 3.3 生命週期規則

1. 開分支前先 `git switch main && git pull --ff-only`。
2. 每天至少 rebase 一次 `origin/main`：

   ```bash
   git fetch origin
   git rebase origin/main
   ```

   若分支已多人共用，改用 `git merge origin/main`，不要 force push 別人的分支。
3. 分支存活 **≤ 3 天**；做不完就拆 PR 或縮小範圍，不要養成「兩週後才合併」的長命分支。
4. PR 合併後刪除遠端分支。
5. 不允許 force push `main`；feature branch 在 rebase 後需 force push 時使用 `--force-with-lease`。

### 3.4 為什麼不用 Git Flow

- Git Flow 的 `develop`、`release/*`、`support/*` 對 3 人、2 個月的專案是過度設計。
- 課程要的是「每個階段可 Demo、可交 Logbook」，不是同時維護多個版本。
- 若老師**硬性要求** `develop`：把 PR 目標改成 `develop`，里程碑再合回 `main`；其餘規範不變。預設不建立 `develop`。

---

## 4. Commit 規範（Conventional Commits）

### 4.1 格式

```text
<type>(<scope>): <subject>

[optional body]

[optional footer]
```

- `subject` 用英文祈使句、全小寫、不加句號，≤ 72 字元。
- 一個 commit 只做一件事；不要 `update stuff`。
- 變更跨模組時，scope 用最主要的模組，body 說明其他影響。

### 4.2 Type

| Type | 用途 | 範例 |
| --- | --- | --- |
| `feat` | 新功能 | `feat(dispatch): add create dispatch order endpoint` |
| `fix` | 修 bug | `fix(inventory): prevent negative stock on concurrent pick` |
| `docs` | 文件 | `docs(readme): add Windows setup steps` |
| `test` | 測試 | `test(dispatch): cover duplicate handover` |
| `refactor` | 重構（行為不變） | `refactor(orders): extract state transition map` |
| `chore` | 工具／依賴／CI | `chore(ci): cache pnpm store` |
| `style` | 格式（不改邏輯） | `style(web): apply prettier` |
| `perf` | 效能 | `perf(tracking): add dispatch_id index` |
| `build` | 建置設定 | `build(api): pin node 24` |

### 4.3 Scope

`auth`、`users`、`inventory`、`orders`、`fulfillment`、`dispatch`、`tracking`、`web`、`api`、`infra`、`shared`、`docs`、`ci`、`db`

### 4.4 Footer

```text
Refs #12
Closes #34
BREAKING CHANGE: dispatch status PATCH endpoint removed; use /assign and /handover
```

### 4.5 範例

```text
feat(fulfillment): generate package label pdf

- add label model and barcode generation
- expose GET /packages/:id/label
- reprint returns the same barcode

Refs #21
```

---

## 5. PR 流程

### 5.1 標準流程

1. **Issue 先行**（功能 PR 必填）：標題、驗收條件、負責人、模組 label。小修改可省略。
2. 從最新 `main` 開 feature branch。
3. 開發＋本機測試：

   ```bash
   pnpm lint
   pnpm typecheck
   pnpm test
   ```

4. rebase `origin/main`，解決衝突。
5. push，開 PR 到 `main`，填 PR 模板。
6. CI 綠燈＋至少 1 位 reviewer approve（**不能自己 approve 自己**）。
7. Squash merge，刪除分支。
8. 若 PR 對應里程碑，確認 tag／Release note。

### 5.2 PR 模板建議

放在 `.github/pull_request_template.md`：

```markdown
## 變更內容
<!-- 一句話說明這個 PR 做了什麼 -->

## 對應用例 / Issue
- Refs #

## 測試方式
- [ ] `pnpm lint`
- [ ] `pnpm typecheck`
- [ ] `pnpm test`
- [ ] 手動操作步驟：

## 影響範圍
- [ ] 需要 migration（已附 migration 檔）
- [ ] 變更 API 契約（已更新 Swagger／`packages/shared`）
- [ ] 需要環境變數（已更新 `.env.example`）
- [ ] 僅前端 / 僅後端 / 跨模組

## 截圖或 API 範例
<!-- UI 變更附截圖；API 變更附 request/response -->

## Checklist
- [ ] 沒有提交 `.env`、密碼、token
- [ ] 新增／修改的業務規則有測試
- [ ] 權限（RBAC）已確認
- [ ] 交易邊界與錯誤碼符合規範
```

### 5.3 Review 規則

- **Review 重點優先序**：正確性 → 一致性／交易 → 權限 → 測試 → 可讀性 → 風格。
- PR 變更行數 guideline：≤ 400 行（不含 lockfile／migration／generated）。超過請拆。
- Reviewer 應在 **1 個工作日內**回覆；不能只寫「LGTM」，至少確認：
  - 有沒有超賣／重複交接的可能？
  - 錯誤碼與狀態轉換是否正確？
  - 有沒有未授權的端點？
  - migration 是否可回滾／是否有資料搬移風險？
- 作者不能自己 merge；G 作為整合負責人，跨模組 PR 必須由 G review。
- 用 GitHub 的 **Squash and merge**；squash 後的標題即 PR 標題，必須符合 Conventional Commits。

### 5.4 衝突處理

- 每天 rebase，不要等到 PR 最後一刻才處理衝突。
- `pnpm-lock.yaml` 衝突：先取 `main` 的版本，再跑 `pnpm install` 產生新 lockfile，確認 diff 合理後提交。
- Prisma migration 衝突：
  - **不要刪除別人的 migration**。
  - 兩邊都改同一個表時，先協調由一人產生合併後的 migration；另一人 rebase 後重跑 `prisma migrate dev`。
  - 已 push 的 migration 不修改，新增一個 migration 修正。
- 跨模組契約衝突：回到 [`03-api-conventions.md`](./03-api-conventions.md)，先改契約與 shared enum，再改實作。

---

## 6. GitHub 設定（G 的 checklist）

### 6.1 建立 repo

- Repo 名稱：`wms`（或課程指定名稱）。
- 可見性：開發期間 **Private**；若課程要求公開，確認歷史中沒有 `.env`／密碼後再轉 Public。
- 預設分支：`main`。
- 加入 E、F 為 collaborator（Write 權限）；老師若需檢查，加入 Read 權限。
- 勾選 Issues、Projects；Actions 保持啟用。

### 6.2 保護 `main`

若方案支援 Rulesets／Branch protection，設定：

- [x] Require a pull request before merging
- [x] Require approvals：1
- [x] Dismiss stale approvals when new commits are pushed
- [x] Require status checks：`CI / quality`（依實際 workflow 名稱）
- [x] Require conversation resolution
- [x] Do not allow force pushes
- [x] Do not allow deletions
- [ ] Require linear history（可選；squash merge 已接近線性）

> GitHub Free 的 private repo 若某些保護功能不可用，至少用團隊規範＋PR 模板補上，並在 Logbook 記錄。

### 6.3 Labels

建議建立：

```text
module:auth      module:inventory   module:orders
module:fulfillment  module:dispatch  module:tracking
module:web       module:infra       module:docs
type:feature     type:bug           type:chore
priority:P0      priority:P1        priority:P2
status:blocked   status:needs-review  status:ready
```

### 6.4 Milestones

| Milestone | 日期 | 內容 |
| --- | --- | --- |
| Phase 1 — 需求奠基 | 2026-10-15 | 技術棧、架構、README、repo、用例 |
| Demo 1 | 2026-10-30 | E 登入／庫存、F 訂單流程、G 整合 |
| Progress Review | 2026-11-03 ～ 11-23 | 進度檢查、Bug 修正 |
| Final | 2026-12-08 | Report、Presentation、最終 Demo |

### 6.5 CODEOWNERS（建議）

放在 `.github/CODEOWNERS`（帳號請替換）：

```text
# 預設由 G 審核
*                       @{{GITHUB_G}}

# 模組 owner
/apps/api/src/modules/auth/           @{{GITHUB_E}}
/apps/api/src/modules/users/          @{{GITHUB_E}}
/apps/api/src/modules/inventory/      @{{GITHUB_E}}
/apps/api/src/modules/orders/         @{{GITHUB_F}}
/apps/api/src/modules/fulfillment/    @{{GITHUB_F}}
/apps/api/src/modules/dispatch/       @{{GITHUB_F}}
/apps/api/src/modules/tracking/       @{{GITHUB_F}}
/apps/web/src/features/auth/          @{{GITHUB_E}}
/apps/web/src/features/inventory/     @{{GITHUB_E}}
/apps/web/src/features/orders/        @{{GITHUB_F}}
/apps/web/src/features/fulfillment/   @{{GITHUB_F}}
/apps/web/src/features/dispatch/      @{{GITHUB_F}}
/apps/web/src/features/tracking/      @{{GITHUB_F}}
/apps/api/prisma/                     @{{GITHUB_G}}
/packages/shared/                     @{{GITHUB_G}}
/.github/                             @{{GITHUB_G}}
```

> CODEOWNERS 只會「自動請求 review」，不是權限控管；仍以 branch protection 為準。

### 6.6 初始建倉順序

```bash
# 1. G 建立空 repo 後，在本機 scaffolding 完成後：
git init
git branch -M main
git add .
git commit -m "chore: initialize WMS monorepo"
git remote add origin git@github.com:{{ORG}}/wms.git
git push -u origin main

# 2. 設定保護規則、labels、milestones、collaborators（Web UI）

# 3. 打第一個里程碑 tag
git tag -a phase-1 -m "Phase 1 requirements foundation"
git push origin phase-1
```

> 不要把 `node_modules`、`.env`、`dist` 帶進第一個 commit。先確認 `.gitignore` 已放在根目錄。

---

## 7. Repository 結構

```text
wms/
├─ .github/
│  ├─ workflows/
│  │  └─ ci.yml                    # G：lint / typecheck / test / build
│  ├─ ISSUE_TEMPLATE/
│  │  ├─ feature.yml
│  │  └─ bug.yml
│  ├─ pull_request_template.md
│  └─ CODEOWNERS
│
├─ apps/
│  ├─ api/                         # NestJS 後端
│  │  ├─ src/
│  │  │  ├─ main.ts                # bootstrap、CORS、ValidationPipe、Swagger
│  │  │  ├─ app.module.ts
│  │  │  ├─ common/
│  │  │  │  ├─ decorators/         # @Public, @Roles, @CurrentUser
│  │  │  │  ├─ filters/            # AllExceptionsFilter
│  │  │  │  ├─ guards/             # JwtAuthGuard, RolesGuard
│  │  │  │  ├─ interceptors/       # ResponseInterceptor, RequestId
│  │  │  │  └─ utils/
│  │  │  ├─ config/                # env validation
│  │  │  ├─ prisma/                # PrismaService, transaction helper
│  │  │  └─ modules/
│  │  │     ├─ auth/               # E
│  │  │     ├─ users/              # E
│  │  │     ├─ inventory/          # E
│  │  │     ├─ orders/             # F
│  │  │     ├─ fulfillment/        # F：pick / pack / label
│  │  │     ├─ dispatch/           # F：dispatch / carrier / fleet / handover
│  │  │     └─ tracking/           # F：delivery query
│  │  ├─ prisma/
│  │  │  ├─ schema.prisma
│  │  │  ├─ migrations/            # 必須提交
│  │  │  └─ seed.ts
│  │  ├─ test/
│  │  │  ├─ e2e/
│  │  │  └─ fixtures/
│  │  ├─ .env.example
│  │  ├─ nest-cli.json
│  │  ├─ tsconfig.json
│  │  └─ package.json
│  │
│  └─ web/                         # React 前端
│     ├─ src/
│     │  ├─ main.tsx
│     │  ├─ app/
│     │  │  ├─ router.tsx
│     │  │  ├─ providers.tsx       # QueryClient, AuthProvider, AntD ConfigProvider
│     │  │  └─ layout/             # sidebar、header、role-aware menu
│     │  ├─ features/
│     │  │  ├─ auth/               # E
│     │  │  ├─ inventory/          # E
│     │  │  ├─ orders/             # F
│     │  │  ├─ fulfillment/        # F
│     │  │  ├─ dispatch/           # F
│     │  │  └─ tracking/           # F
│     │  ├─ components/            # 共用 UI（StatusTag, PageHeader, EmptyState）
│     │  ├─ lib/                   # api client, query client, auth storage
│     │  ├─ routes/                # route guards / lazy routes
│     │  ├─ styles/
│     │  └─ types/
│     ├─ public/
│     ├─ .env.example
│     ├─ vite.config.ts
│     ├─ tsconfig.json
│     └─ package.json
│
├─ packages/
│  ├─ shared/                      # 共用 enum / 常數 / OpenAPI 產生的型別
│  │  ├─ src/
│  │  │  ├─ roles.ts               # Role enum
│  │  │  ├─ statuses.ts            # Order/PickList/Package/Dispatch/Tracking status
│  │  │  ├─ permissions.ts         # role → action 對照
│  │  │  └─ api-types.ts           # 由 OpenAPI 產生，不手改
│  │  ├─ package.json
│  │  └─ tsconfig.json
│  └─ config/                      # 共用 eslint / tsconfig（可選）
│
├─ infra/
│  ├─ compose/
│  │  ├─ docker-compose.yml        # PostgreSQL 17 + Adminer
│  │  └─ .env.example             # 本機 DB 帳密／埠（複製為 .env）
│  └─ scripts/                     # 備份、seed、CI 輔助腳本
│
├─ docs/
│  ├─ 01-tech-stack.md
│  ├─ 02-repo-structure-and-git-workflow.md
│  ├─ 03-api-conventions.md
│  ├─ 04-f-module-blueprint.md
│  ├─ adr/                         # 架構決策紀錄（可選）
│  └─ api/
│     └─ openapi.json              # 由 API 產生，CI 檢查是否更新
│
├─ .editorconfig
├─ .gitattributes
├─ .gitignore
├─ .nvmrc                          # 24
├─ package.json                    # root scripts
├─ pnpm-workspace.yaml
├─ pnpm-lock.yaml                  # 必須提交
└─ README.md
```

> **Package 名稱**：`apps/api` 用 `@wms/api`、`apps/web` 用 `@wms/web`、`packages/shared` 用 `@wms/shared`。因此指令統一寫 `pnpm --filter @wms/api ...`、`pnpm --filter @wms/web ...`；root `package.json` 再用 `pnpm -r` 包裝常用指令，讓大家不用記長指令。

### 7.1 後端模組內部結構

以 `dispatch` 為例：

```text
modules/dispatch/
├─ dispatch.module.ts
├─ dispatch.controller.ts          # 只做 HTTP 轉接、DTO 驗證、權限
├─ dispatch.service.ts             # 用例編排、交易邊界
├─ dispatch-state.ts               # 狀態機純函式（可單元測試）
├─ dto/
│  ├─ create-dispatch.dto.ts
│  ├─ assign-fleet.dto.ts
│  └─ handover.dto.ts
├─ contracts/
│  └─ inventory.port.ts            # 與 E 的跨模組介面（若有）
└─ dispatch.service.spec.ts
```

規則：

- Controller 不寫 SQL、不開交易。
- Service 可以開交易；跨模組呼叫時把 `tx` 傳出去。
- 狀態機、數量驗證寫成純函式，方便測試。
- DTO 只做輸入格式驗證；業務規則在 service。
- 不是每個模組都需要 `contracts/`、`repositories/`；**不要為了對稱而建空資料夾**。

### 7.2 前端 feature 內部結構

以 `dispatch` 為例：

```text
features/dispatch/
├─ api/
│  ├─ queries.ts                   # useDispatchList, useDispatchDetail
│  └─ mutations.ts                 # useCreateDispatch, useAssignFleet, useHandover
├─ components/
│  ├─ DispatchStatusTag.tsx
│  └─ PackageSelector.tsx
├─ pages/
│  ├─ DispatchListPage.tsx
│  ├─ DispatchDetailPage.tsx
│  └─ CreateDispatchPage.tsx
├─ hooks/
├─ schemas/                        # 表單驗證（zod 或 antd rules）
├─ types.ts
└─ index.ts                        # 對外公開；其他 feature 不 deep import
```

規則：

- 一個 feature 只透過 `index.ts` 對外暴露；避免跨 feature 深層 import。
- 共用元件放 `components/`，不要複製貼上表格／狀態標籤。
- API 呼叫集中在 `api/`；頁面不直接寫 `fetch`。
- 伺服器狀態用 TanStack Query；表單／UI 狀態留在 component。

### 7.3 命名慣例

| 對象 | 慣例 | 範例 |
| --- | --- | --- |
| 檔案／資料夾 | kebab-case | `dispatch-state.ts`、`create-dispatch.dto.ts` |
| TS class／component | PascalCase | `DispatchService`、`DispatchListPage` |
| 函式／變數 | camelCase | `createDispatch`、`isHandoverAllowed` |
| DB table／column | snake_case | `dispatch_orders`、`handover_at` |
| API JSON | camelCase | `dispatchNo`、`handedOverAt` |
| Enum value | UPPER_SNAKE_CASE | `HANDED_OVER`、`IN_TRANSIT` |
| 環境變數 | UPPER_SNAKE_CASE | `DATABASE_URL`、`JWT_ACCESS_SECRET` |
| 測試 | `*.spec.ts`（單元）、`*.e2e-spec.ts`（e2e） | `dispatch.service.spec.ts` |

---

## 8. CI 與品質閘門（G 負責）

### 8.1 PR 必跑檢查

```text
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

若後端 e2e 需要資料庫：

- GitHub Actions 用 `services: postgres:17`，設定 `DATABASE_URL` 指向 service。
- 執行 `pnpm --filter @wms/api exec prisma migrate deploy`，再跑 `pnpm --filter @wms/api test:e2e`。

### 8.2 建議的 `ci.yml` 結構

```yaml
name: CI
on:
  pull_request:
  push:
    branches: [main]

jobs:
  quality:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:17-alpine
        env:
          POSTGRES_USER: wms
          POSTGRES_PASSWORD: wms_test_password
          POSTGRES_DB: wms_test
        ports: ['5432:5432']
        options: >-
          --health-cmd "pg_isready -U wms -d wms_test"
          --health-interval 5s
          --health-timeout 3s
          --health-retries 10
    env:
      DATABASE_URL: postgresql://wms:wms_test_password@localhost:5432/wms_test?schema=public
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm --filter @wms/api exec prisma generate
      - run: pnpm --filter @wms/api exec prisma migrate deploy
      - run: pnpm test
      # 若 e2e 已建立，再加：
      # - run: pnpm --filter @wms/api test:e2e
      - run: pnpm build
```

> 這是骨架，實際 script 名稱以 G scaffold 出來的 `package.json` 為準。CI 必須在 Phase 1 結束前跑通一次，不要等到 Phase 2 才發現壞掉。

### 8.3 其他建議

- 啟用 Dependabot（每月一次，pnpm 生態）。
- 啟用 CodeQL（若課程要求或時間允許）。
- 不要把 deployment 放進 Phase 1 CI；先確保品質閘門。
- CI 失敗時，PR 作者負責修，不要 bypass。

---

## 9. 里程碑 Tag 與 Release

```bash
# Phase 1 需求凍結
git tag -a phase-1 -m "Phase 1 requirements foundation"
git push origin phase-1

# 10/30 Demo
git tag -a demo-2026-10-30 -m "Phase 2 demo"
git push origin demo-2026-10-30

# 最終提交
git tag -a v1.0.0 -m "Final submission"
git push origin v1.0.0
```

- Tag 打在 `main` 上，不要在 feature branch。
- Release note 寫：新增功能、已知問題、Demo 帳號、啟動方式。
- 12/08 最終版請保留 tag 與對應的 Report 版本。

---

## 10. 每日／每週節奏（建議）

| 時間 | 動作 |
| --- | --- |
| 每日開始 | `git switch main && git pull`；看 Project board；認領 issue |
| 每日結束 | Push 分支（即使未完成）；PR 開 draft；在群組回報阻塞 |
| 每週一 | 30 分鐘 sync：上週完成、本週目標、契約變更、風險 |
| 每週五 | 合併清理：關閉 stale PR、更新 README／Logbook、確認 `main` 可跑 |
| 里程碑前 2 天 | Code freeze：只收 bug fix；G 建 tag、跑完整 demo 腳本 |

---

## 11. 常見錯誤（避免）

1. 直接 push `main`，或把 `.env` 推上去。
2. 一個 PR 同時做登入、庫存、派送三個模組，review 無法聚焦。
3. 分支活兩週，最後 merge 時衝突爆炸。
4. 改了 Prisma schema 但沒提交 migration。
5. 兩個人都產生 migration，互相覆蓋。
6. 把 `node_modules`、`dist`、`.env` 帶進 commit。
7. 把 `pnpm-lock.yaml` 放進 `.gitignore`（絕對不要）。
8. 用 `git push --force` 覆蓋 `main` 或別人的分支。
9. PR 沒有驗收條件，reviewer 只能憑感覺。
10. CI 紅燈還 merge，理由是「先求有」。

---

## 12. 下一步（G）

- [ ] 建立 private repo `wms`，預設分支 `main`。
- [ ] 放入 `.gitignore`、`.gitattributes`、`.editorconfig`、README。
- [ ] Scaffold `apps/api`（NestJS）、`apps/web`（React + Vite）、`packages/shared`。
- [ ] 放入 `infra/compose/docker-compose.yml`，確認 `docker compose up -d` 成功。
- [ ] 建立 CI workflow，讓第一個 PR 跑通 lint / typecheck / test / build。
- [ ] 設定 branch protection、labels、milestones、PR 模板、CODEOWNERS。
- [ ] 開一個 `chore/repo-bootstrap` PR，讓 E／F 一起 review，作為流程示範。
- [ ] 在 `main` 打 `phase-1` tag。
- [ ] 把 repo 連結、Demo 帳號、啟動方式補進 README 與 Logbook。
