# WMS 倉庫管理系統（Warehouse Management System）

[![CI](https://github.com/chenheungkuen-beep/wms-phase1/actions/workflows/ci.yml/badge.svg)](https://github.com/chenheungkuen-beep/wms-phase1/actions/workflows/ci.yml)

> **2026-10-30 重大更新：改用 React + Firebase**
>
> 本 repo 已從 NestJS／PostgreSQL 改為 **React 19 + Firebase Auth（Google）＋ Firestore ＋ Cloud Functions v2（Blaze）＋ Storage ＋ Hosting**。  
> 新程式在 `web/`、`functions/`、`packages/shared/`；設定與部署見 [`docs/05`](./docs/05-f-firebase-blueprint.md)、[`docs/06`](./docs/06-g-setup-checklist.md)；目前實作狀態見 [`docs/07`](./docs/07-f-implementation-status.md)。  
> 下面的 §4–§13 是舊的 NestJS／PostgreSQL 說明，**只作歷史參考**；請不要照舊步驟安裝。新的快速開始在 §6.0。

> **模板使用說明（建立 repo 後請刪除本段）**
>
> 1. 將 `{{ORG}}`、`{{REPO}}`、`{{TEAM}}` 取代為實際的 GitHub 組織／帳號、repo 名稱與組員。
> 2. 本 README 假設 G 已完成 monorepo scaffold（`apps/api`、`apps/web`、`packages/shared`）；若尚未 scaffold，快速開始的指令會在 scaffold 完成後生效。
> 3. 安裝章節以 **Windows 11 + PowerShell** 為主；macOS／Linux 差異見 §5.3。
> 4. 技術棧、分支策略、API 規範與 F 模組藍圖分別在 `docs/01`～`docs/04`。

---

## 1. 專案簡介

本專案是三人團隊開發的倉庫管理系統（WMS），涵蓋：

- 登入與角色權限（Warehouse Manager、Warehouse Staff、Packer、Logistics Coordinator）。
- 入庫接收、上架、庫存盤點、庫存調整審批。
- 訂單揀貨、打包、標籤列印。
- 派送單建立、承運商／車隊分配、貨物交接。
- 配送查詢與狀態時間軸。

**架構**：前後端分離的 SPA + RESTful API，採模組化單體（Modular Monolith）。庫存與派送流程共用同一個 PostgreSQL 交易，確保不會超賣、不會重複交接。

---

## 2. 團隊分工

| 成員 | 負責模組 | 主要交付 |
| --- | --- | --- |
| **E** | 登入、使用者與權限、庫存 | JWT／RBAC、入庫、上架、盤點、庫存調整、庫存保留與扣減 |
| **F** | 訂單、揀貨、打包、派送、配送查詢 | Pick List、Pack & Label、Create Dispatch、Assign Carrier & Fleet、Confirm Cargo Handover、Tracking |
| **G** | GitHub 整合、CI、模組聯調 | Repo、分支保護、CI、OpenAPI 契約、整合／E2E、Release tag |

> 組員：{{TEAM}}

---

## 3. 功能範圍（MVP）

### 3.1 納入

- 單一倉庫；多倉庫列為未來展望。
- 訂單由 seed／匯入提供，F 負責查詢與履行流程。
- Packer：查看自己被分配的揀貨清單、開始／完成揀貨、建立包裝、封箱、產生／重印標籤。
- Logistics Coordinator：建立派送單、分配承運商與車隊、確認交接、查詢配送狀態。
- 庫存保留（reservation）與交接時扣減；庫存流水帳與餘額。
- 角色權限、稽核紀錄、錯誤處理、基本測試與 CI。

### 3.2 不納入（Phase 2 以後或未來展望）

- 微服務、訊息佇列、Redis、Kubernetes。
- 多倉庫、跨倉調撥。
- 真實承運商 API／GPS 即時追蹤（MVP 用手動／模擬事件）。
- 條碼槍硬體整合（先用瀏覽器列印 PDF 標籤）。
- 營運分析 BI、複雜報表。
- 金流、發票、客戶前台。

---

## 4. 技術棧

| 層 | 技術 | 版本基準 |
| --- | --- | --- |
| 前端 | React + TypeScript + Vite + Ant Design + TanStack Query | React 19 / Vite 最新穩定版 |
| 後端 | NestJS + TypeScript | NestJS 11+ |
| 資料庫 | PostgreSQL | 17（Docker） |
| ORM | Prisma | 6+ |
| 認證 | JWT（Access + Refresh）＋ RBAC | `@nestjs/jwt` + Passport |
| API 文件 | OpenAPI / Swagger | `/api/docs` |
| Monorepo | pnpm workspaces | Node.js 24 LTS、pnpm 10+ |
| 測試 | Jest + Supertest、Vitest + React Testing Library | Playwright 於 Phase 3 選配 |
| CI | GitHub Actions | lint / typecheck / test / build |

完整選型理由、替代方案與一致性設計見 [`docs/01-tech-stack.md`](./docs/01-tech-stack.md)。

### 4.1 系統架構

```text
┌───────────────────────────┐        REST / JSON         ┌──────────────────────────────┐
│  React SPA (Vite, :5173)  │  ───────────────────────▶  │  NestJS API (:3000)          │
│  Ant Design + TanStack     │  ◀───────────────────────  │  JWT / RBAC / Swagger        │
│  Query + React Router      │        /api/v1             │  Modular Monolith            │
└───────────────────────────┘                            └──────────────┬───────────────┘
                                                                        │ Prisma
                                                                        ▼
                                                          ┌──────────────────────────────┐
                                                          │  PostgreSQL 17 (:5432)       │
                                                          │  Docker Compose + Adminer    │
                                                          └──────────────────────────────┘
```

### 4.2 模組邊界

```text
apps/api/src/modules/
├─ auth/          # E：登入、JWT、RBAC
├─ users/         # E：使用者
├─ inventory/     # E：庫存餘額、流水、保留、調整
├─ orders/        # F：訂單查詢、狀態
├─ fulfillment/   # F：揀貨、打包、標籤
├─ dispatch/      # F：派送單、承運商／車隊、交接
└─ tracking/      # F：配送查詢、事件時間軸
```

跨模組規則：**只能透過 service／port 呼叫，不直接寫別人的表**；需要原子性時由呼叫方開交易並把 `tx` 傳入。詳見 `docs/01` §5 與 `docs/03` §12。

---

## 5. 環境需求與安裝

### 5.1 必要工具

| 工具 | 版本 | 用途 | 檢查指令 |
| --- | --- | --- | --- |
| Git | 2.40+ | 版本控制 | `git --version` |
| Node.js | **24 LTS** | 前後端執行環境 | `node -v` |
| pnpm | 10+ | Monorepo 套件管理 | `pnpm -v` |
| Docker Desktop | 最新穩定版 | PostgreSQL／Adminer | `docker compose version` |
| VS Code | 最新版 | 建議 IDE | `code -v` |

> 不需要原生安裝 PostgreSQL；預設用 Docker。若不能使用 Docker，見 §13.1。

### 5.2 Windows 11 安裝（PowerShell）

```powershell
# Git
winget install --id Git.Git -e --source winget

# Node.js 24 LTS
winget install --id OpenJS.NodeJS.LTS -e --source winget

# Docker Desktop（需要 WSL2；安裝後可能要重新開機）
winget install --id Docker.DockerDesktop -e --source winget

# 重新開啟 PowerShell，讓 PATH 生效
node -v
git --version
```

若 `winget` 無法使用，改用手動安裝：

| 工具 | 下載 |
| --- | --- |
| Git for Windows | <https://git-scm.com/download/win> |
| Node.js LTS | <https://nodejs.org/en/download> |
| Docker Desktop | <https://www.docker.com/products/docker-desktop/> |

啟用 pnpm（Node 24 內建 Corepack）：

```powershell
corepack enable
corepack prepare pnpm@latest --activate
pnpm -v
```

若 `corepack` 不存在或失敗：

```powershell
npm install -g pnpm@10
pnpm -v
```

Docker／WSL2：

```powershell
wsl --install
wsl --update
```

安裝後開啟 Docker Desktop，等到左下角顯示 **Engine running**。若 BIOS 未開啟虛擬化，需進 BIOS 開啟 VT-x／AMD-V。

**建議的 VS Code 擴充：**

- ESLint
- Prettier - Code formatter
- Prisma
- Docker
- GitLens
- Error Lens

### 5.3 macOS／Linux（簡要）

```bash
# macOS（Homebrew）
brew install git node@24 pnpm
brew install --cask docker
# 或使用 OrbStack / Colima 取代 Docker Desktop

# Ubuntu（範例）
sudo apt update
sudo apt install -y git curl
# Node 24 建議用 nvm：
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
nvm install 24
nvm use 24
corepack enable
corepack prepare pnpm@latest --activate
```

Docker Engine／Docker Desktop 依平台安裝；確認 `docker compose version` 可用。

### 5.4 Git 基本設定

```bash
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
git config --global init.defaultBranch main
git config --global core.autocrlf false
```

SSH key（建議，避免每次輸入密碼）：

```bash
ssh-keygen -t ed25519 -C "you@example.com"
# 將 ~/.ssh/id_ed25519.pub 貼到 GitHub → Settings → SSH and GPG keys
ssh -T git@github.com
```

---

## 6.0 快速開始（Firebase 版，2026-10-30 起）

```powershell
# 1. 安裝依賴
npm ci

# 2. 建立前端 env（本機 emulator 可用 demo 預設值）
Copy-Item web/.env.example web/.env

# 3. 啟動 emulator（需要 Java 21）
npm run emulators

# 4. 另一個 terminal：灌 seed
npm run seed

# 5. 另一個 terminal：啟動前端
npm run dev:web
# 或 build 後用 Hosting emulator：http://localhost:5000
```

- 本機測試帳號：`packer@wms.local` / `coordinator@wms.local` / `manager@wms.local` / `staff@wms.local`，密碼 `Dev@12345`。
- Emulator 使用假 project `demo-wms`，不需要真的 Firebase 專案。
- 真 Firebase 專案、Blaze、Google OAuth、部署與 branch protection 見 [`docs/06`](./docs/06-g-setup-checklist.md)。
- 架構、Firestore schema、callables、rules、交易設計見 [`docs/05`](./docs/05-f-firebase-blueprint.md)。

> 以下 §6 之後的 NestJS／PostgreSQL 步驟為舊版說明，已不適用；保留作歷史對照。

---

## 6. 快速開始（舊版 NestJS／PostgreSQL，已不適用）

### Step 0：選擇專案路徑

請避免中文、空格與 OneDrive 同步資料夾（Windows 上容易出現檔案鎖定／路徑問題）：

```powershell
New-Item -ItemType Directory -Force C:\dev | Out-Null
cd C:\dev
```

### Step 1：Clone

```powershell
git clone git@github.com:chenheungkuen-beep/wms-phase1.git wms
cd wms
```

若尚未設定 SSH，改用 HTTPS：

```powershell
git clone https://github.com/chenheungkuen-beep/wms-phase1.git wms
cd wms
```

### Step 2：安裝依賴

```powershell
pnpm install
```

> 第一次安裝會下載 Prisma engine，可能需要幾分鐘。請確認只有 `pnpm-lock.yaml`，不要混用 npm／yarn。

### Step 3：建立環境變數

```powershell
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env
```

macOS／Linux：

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

若 scaffold 尚未提供 `.env.example`，先建立以下內容（**僅本機開發用，不要提交**）：

`apps/api/.env`

```dotenv
NODE_ENV=development
PORT=3000
DATABASE_URL="postgresql://wms:wms_dev_password@localhost:5432/wms?schema=public"
CORS_ORIGIN="http://localhost:5173"
JWT_ACCESS_SECRET="dev-access-secret-change-me-at-least-32-chars"
JWT_REFRESH_SECRET="dev-refresh-secret-change-me-at-least-32-chars"
JWT_ACCESS_TTL="15m"
JWT_REFRESH_TTL="7d"
BCRYPT_ROUNDS=12
```

`apps/web/.env`

```dotenv
VITE_API_BASE_URL="http://localhost:3000/api/v1"
VITE_APP_NAME="WMS"
```

### Step 4：啟動資料庫

可選：自訂 DB 帳密／埠（不建也能用預設值）：

```powershell
Copy-Item infra/compose/.env.example infra/compose/.env
```

> 若改了 compose 的帳號／密碼／埠，記得同步更新 `apps/api/.env` 的 `DATABASE_URL`。

```powershell
docker compose -f infra/compose/docker-compose.yml up -d
docker compose -f infra/compose/docker-compose.yml ps
```

預期看到 `wms-db` 狀態為 `healthy`，`wms-adminer` 為 `running`。

- PostgreSQL：`localhost:5432`
- Adminer（DB UI）：<http://localhost:8080>
  - System：`PostgreSQL`
  - Server：`db`
  - Username：`wms`
  - Password：`wms_dev_password`
  - Database：`wms`

若 5432 被原生 PostgreSQL 佔用，改用 5433。若已建立 `infra/compose/.env`，把 `POSTGRES_PORT` 改成 `5433`；否則用環境變數：

```powershell
$env:POSTGRES_PORT="5433"
docker compose -f infra/compose/docker-compose.yml up -d
```

並把 `apps/api/.env` 的 `DATABASE_URL` 改成 `localhost:5433`。

### Step 5：建立資料表與種子資料

```powershell
pnpm db:migrate
pnpm db:seed
```

- `db:migrate` 會套用 `apps/api/prisma/migrations` 並產生 Prisma Client。
- `db:seed` 會建立角色、示範使用者、SKU、訂單、承運商／車隊等資料；seed 應可重複執行（idempotent）。

### Step 6：啟動開發伺服器

```powershell
pnpm dev
```

會同時啟動：

| 服務 | URL |
| --- | --- |
| 前端（Vite） | <http://localhost:5173> |
| 後端 API | <http://localhost:3000/api/v1> |
| Swagger UI | <http://localhost:3000/api/docs> |
| 健康檢查 | <http://localhost:3000/health> |
| Adminer | <http://localhost:8080> |
| Prisma Studio（選用） | `pnpm db:studio` → <http://localhost:5555> |

只啟動其中一個：

```powershell
pnpm --filter @wms/api dev
pnpm --filter @wms/web dev
```

### Step 7：驗證

```powershell
# PowerShell
Invoke-RestMethod http://localhost:3000/health

# 或 curl.exe（Windows 的 curl 別名可能指向 Invoke-WebRequest）
curl.exe http://localhost:3000/health
```

開啟 <http://localhost:5173>，以種子帳號登入。

### 6.1 種子帳號（僅限本機）

| 角色 | Email | 密碼 |
| --- | --- | --- |
| Warehouse Manager | `manager@wms.local` | `Dev@12345` |
| Warehouse Staff | `staff@wms.local` | `Dev@12345` |
| Packer | `packer@wms.local` | `Dev@12345` |
| Logistics Coordinator | `coordinator@wms.local` | `Dev@12345` |

> 這些帳號只存在於本機 seed；**絕對不要**用在正式環境或公開 Demo。正式環境密碼由環境變數／管理者建立。

---

## 7. 常用指令

| 指令 | 說明 |
| --- | --- |
| `pnpm dev` | 同時啟動 API 與 Web（開發模式） |
| `pnpm build` | 建置所有 apps／packages |
| `pnpm lint` | ESLint 檢查 |
| `pnpm lint:fix` | ESLint 自動修正 |
| `pnpm format` | Prettier 格式化 |
| `pnpm typecheck` | TypeScript 型別檢查（不產生檔案） |
| `pnpm test` | 單元測試（Jest + Vitest） |
| `pnpm test:e2e` | 後端 E2E（需 PostgreSQL） |
| `pnpm db:migrate` | `prisma migrate dev`（開發 migration） |
| `pnpm db:deploy` | `prisma migrate deploy`（CI／正式環境） |
| `pnpm db:seed` | 執行 seed |
| `pnpm db:reset` | **刪除並重建本機 DB**（破壞性，僅本機） |
| `pnpm db:studio` | 開啟 Prisma Studio |
| `pnpm api:types` | 由 OpenAPI 產生前端型別 |

新增 migration（範例）：

```powershell
pnpm --filter @wms/api exec prisma migrate dev --name add_dispatch_tables
```

> migration 檔必須提交；已 push 的 migration 不可修改，請新增一個修正用的 migration。

---

## 8. 環境變數

### 8.1 API（`apps/api/.env`）

| 變數 | 範例 | 說明 |
| --- | --- | --- |
| `NODE_ENV` | `development` | 執行環境 |
| `PORT` | `3000` | API 埠 |
| `DATABASE_URL` | `postgresql://wms:wms_dev_password@localhost:5432/wms?schema=public` | Prisma 連線字串 |
| `CORS_ORIGIN` | `http://localhost:5173` | 允許的前端來源；多個用逗號分隔 |
| `JWT_ACCESS_SECRET` | `dev-...` | Access token 簽章密鑰，≥ 32 字元 |
| `JWT_REFRESH_SECRET` | `dev-...` | Refresh token 簽章密鑰，≥ 32 字元 |
| `JWT_ACCESS_TTL` | `15m` | Access token 有效期 |
| `JWT_REFRESH_TTL` | `7d` | Refresh token 有效期 |
| `BCRYPT_ROUNDS` | `12` | 密碼雜湊成本 |

### 8.2 Web（`apps/web/.env`）

| 變數 | 範例 | 說明 |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `http://localhost:3000/api/v1` | API base URL |
| `VITE_APP_NAME` | `WMS` | 顯示名稱 |

規則：

- `.env` 已列入 `.gitignore`；只提交 `.env.example`。
- 正式環境機密放 GitHub Secrets／部署平台，不寫進 repo。
- 變更環境變數後需重啟 dev server。

---

## 9. API 與 Swagger

- Base URL：`http://localhost:3000/api/v1`
- Swagger UI：<http://localhost:3000/api/docs>
- OpenAPI JSON：<http://localhost:3000/api/docs-json>
- 認證：`Authorization: Bearer <accessToken>`
- 錯誤格式：`{ "error": { "code", "message", "details", "requestId" } }`

登入範例（PowerShell）：

```powershell
$body = @{ email = "packer@wms.local"; password = "Dev@12345" } | ConvertTo-Json
$res = Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/v1/auth/login `
  -ContentType "application/json" -Body $body
$res.data.accessToken
```

完整規範（分頁、冪等、狀態碼、錯誤碼、版本）見 [`docs/03-api-conventions.md`](./docs/03-api-conventions.md)。

---

## 10. 測試與品質

```powershell
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e    # 需要 DB 已啟動
pnpm build
```

- **後端單元測試**：狀態機、數量驗證、權限 guard、錯誤碼。
- **後端 E2E**：真實 PostgreSQL；涵蓋揀貨 → 打包 → 派送 → 交接、重複交接、併發建立、庫存 rollback。
- **前端**：Vitest + React Testing Library；關鍵頁面與表單。
- **Playwright**（Phase 3 選配）：登入 → 揀貨 → 打包 → 派送 → 交接的 happy path。
- 不以「總覆蓋率」為唯一目標；**關鍵業務規則必須有測試**，尤其是併發與交易。

### Definition of Done（每個 PR）

- [ ] `pnpm lint`、`pnpm typecheck`、`pnpm test` 通過。
- [ ] 新功能有對應測試（至少 happy path＋一個失敗案例）。
- [ ] 有 RBAC 檢查，且測過 403。
- [ ] 有 migration（若有 schema 變更）且已提交。
- [ ] Swagger／`openapi.json` 已更新（若有 API 變更）。
- [ ] 沒有提交 `.env`、密碼、token、個資。
- [ ] 交易邊界與錯誤碼符合 `docs/03`。
- [ ] PR 至少 1 位 reviewer approve；作者不自行 merge。

---

## 11. Git 工作流

- 長期分支只有 `main`，永遠保持可執行／可 Demo。
- 功能從 `main` 開短命分支，PR 回 `main`，**Squash merge**。
- 分支命名：`feat/<scope>-<desc>`、`fix/...`、`docs/...`、`chore/...`、`test/...`。
- Commit 使用 Conventional Commits：

```text
feat(dispatch): add create dispatch order endpoint
fix(inventory): prevent negative stock on concurrent pick
docs(readme): add Windows setup steps
test(dispatch): cover duplicate handover
```

- PR 必須通過 CI＋1 approval，且不能自己 approve 自己。
- 里程碑用 tag：`phase-1`、`demo-2026-10-30`、`v1.0.0`。

完整分支策略、PR 模板、CODEOWNERS、CI 設定見 [`docs/02-repo-structure-and-git-workflow.md`](./docs/02-repo-structure-and-git-workflow.md)。

---

## 12. 專案里程碑

| 階段 | 日期 | 主要交付 |
| --- | --- | --- |
| Phase 1 需求奠基 | 2026-10-06 ～ 10-15 | 技術棧、架構、Repo、README、用例與狀態機 |
| Phase 2 核心開發 | 2026-10-15 ～ 10-30 | E 登入／庫存、F 訂單／派送、G 整合；10/30 Demo |
| Phase 3 整合與穩定 | 2026-10-30 ～ 11-15 | 功能整合、Bug 修正、測試、README 更新；11/15 Logbook |
| Phase 4 提交 | 2026-11-15 ～ 12-08 | Demo、15–25 頁簡報、1000 字 Report、12/08 最終提交 |

> 日期依課程 Timeline；若老師調整，請同步更新本表與 GitHub Milestones。

---

## 13. 疑難排解

### 13.1 不使用 Docker：原生 PostgreSQL

1. 下載並安裝 PostgreSQL 17（Windows installer）。
2. 安裝時設定 superuser 密碼，port 保持 `5432`。
3. 用 pgAdmin 或 `psql` 建立角色與資料庫：

```sql
CREATE ROLE wms WITH LOGIN PASSWORD 'wms_dev_password';
CREATE DATABASE wms OWNER wms;
GRANT ALL PRIVILEGES ON DATABASE wms TO wms;
```

4. 將 `apps/api/.env` 的 `DATABASE_URL` 改為：

```dotenv
DATABASE_URL="postgresql://wms:wms_dev_password@localhost:5432/wms?schema=public"
```

5. 執行 `pnpm db:migrate && pnpm db:seed`。

若原生 PostgreSQL 已佔用 5432，請把 Docker 的 `POSTGRES_PORT` 設為 5433，或反向調整原生服務。

### 13.2 常見問題

| 症狀 | 原因 | 解法 |
| --- | --- | --- |
| `pnpm: 無法辨識` | PATH 未生效／未安裝 | 重開終端機；`corepack enable`；或 `npm i -g pnpm@10` |
| `running scripts is disabled on this system` | PowerShell 執行原則 | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| `docker: command not found` | Docker 未安裝／未啟動 | 開啟 Docker Desktop；重開終端機；確認 `docker compose version` |
| `Cannot connect to the Docker daemon` | Docker Engine 未跑 | 啟動 Docker Desktop；`wsl --update`；確認虛擬化已開 |
| `port is already allocated`（5432） | 本機已有 PostgreSQL | 設 `$env:POSTGRES_PORT="5433"`，同步改 `DATABASE_URL` |
| `EADDRINUSE :3000`／`:5173` | 埠被佔用 | `netstat -ano \| findstr :3000` 找 PID，確認後 `taskkill /PID <PID> /F`，或改 `PORT` |
| Prisma `P1001: Can't reach database server` | DB 沒起來／host 錯 | `docker compose ps`、`docker compose logs db`；確認 `localhost:5432` |
| Prisma `P3009: failed migrations` | 之前的 migration 失敗 | 本機可 `pnpm db:reset`（會清資料）；或 `prisma migrate resolve` |
| `EPERM`／檔案被鎖 | OneDrive／防毒／中文路徑 | 把專案移到 `C:\dev\wms`，暫停 OneDrive 同步該資料夾 |
| ESLint 大量 CRLF 錯誤 | Windows 換行 | 確認 `.gitattributes` 存在；`git add --renormalize .`；`git config core.autocrlf false` |
| Node 版本錯誤 | 用到舊版 Node | `node -v` 應為 24.x；用 nvm／fnm 切換；確認 `.nvmrc` |
| Adminer 連不上 | Server 填錯 | Docker 內部主機名是 `db`；從主機連線才是 `localhost` |
| 登入後一直 401 | token 過期／secret 變更 | 重新登入；確認 `.env` 的 JWT secret 沒被改；重啟 API |
| CORS 錯誤 | `CORS_ORIGIN` 不符 | 確認前端是 `http://localhost:5173`，且 API 已重啟 |
| `docker compose` 找不到 | 舊版 Docker | 使用 Docker Desktop 內建的 Compose V2，不要用 `docker-compose` |

### 13.3 重設本機環境（會清空資料）

```powershell
pnpm db:reset
pnpm db:seed
```

若連 Docker volume 都要清掉：

```powershell
docker compose -f infra/compose/docker-compose.yml down -v
docker compose -f infra/compose/docker-compose.yml up -d
pnpm db:migrate
pnpm db:seed
```

> `down -v` 會刪除 PostgreSQL volume；只在本機開發使用。

### 13.4 網路／鏡像（可選）

若所在地區連 npm registry／Docker Hub 很慢，可在**團隊統一**的前提下使用鏡像或 proxy：

```powershell
# 只在團隊同意時使用；確認鏡像來源可信
pnpm config set registry https://registry.npmmirror.com
pnpm config get registry

# Docker Desktop → Settings → Resources → Proxies 設定 HTTP/HTTPS proxy
docker pull postgres:17-alpine
```

- 不要用來路不明的 Docker image；本專案只需要 `postgres:17-alpine` 與 `adminer:4`。
- 換回官方 registry：`pnpm config set registry https://registry.npmjs.org`。
- 校園網路若封鎖 Docker Hub，請改用學校提供的 registry mirror 或請 G 協助。

---

## 14. 文件索引

| 文件 | 內容 |
| --- | --- |
| [`docs/01-tech-stack.md`](./docs/01-tech-stack.md) | 技術棧決策、架構、一致性設計、替代方案 |
| [`docs/02-repo-structure-and-git-workflow.md`](./docs/02-repo-structure-and-git-workflow.md) | Monorepo 結構、分支策略、Commit／PR 規範、CI、G 的建倉 checklist |
| [`docs/03-api-conventions.md`](./docs/03-api-conventions.md) | REST 契約、錯誤碼、分頁、冪等、樂觀鎖、OpenAPI 流程 |
| [`docs/04-f-module-blueprint.md`](./docs/04-f-module-blueprint.md) | F 的用例、狀態機、資料模型、API、交易與測試清單（PostgreSQL 版；§5–§8 已被 docs/05 取代） |
| [`docs/05-f-firebase-blueprint.md`](./docs/05-f-firebase-blueprint.md) | **F 模組 Firebase 實作藍圖**：React + Firestore + Cloud Functions + Blaze、schema、rules、callables、交易、測試 |
| [`docs/06-g-setup-checklist.md`](./docs/06-g-setup-checklist.md) | G 的 GitHub／Firebase 設定與部署 checklist |
| [`docs/07-f-implementation-status.md`](./docs/07-f-implementation-status.md) | F 模組目前實作狀態與 TODO |
| [`docs/08-user-guide.md`](./docs/08-user-guide.md) | **系統使用手冊**：登入、角色操作、Demo 流程、限制、疑難排解 |
| [`docs/09-database-guide.md`](./docs/09-database-guide.md) | **Firestore 資料庫使用指南**：collections、查詢、寫入、seed、索引、交易、常見錯誤 |
| `infra/compose/docker-compose.yml` | PostgreSQL 17 + Adminer（Firebase 版不再使用） |

> **2026-10-30 更新**：團隊已決定 F 模組改用 **React + Firebase（Auth／Firestore／Cloud Functions／Blaze）**。`docs/01`–`04` 與本 README 的 NestJS／PostgreSQL 章節尚未全面改寫；目前以 `docs/05` 為 F 的實作依據。

---

## 15. 常見問答

**Q：為什麼不用 MySQL？**
A：MySQL 8 也能做，但本專案選 PostgreSQL 17，因為約束、partial unique index、交易與鎖的語意更直接。若課程硬性要求 MySQL，必須在 Phase 1 決定並全隊統一，詳見 `docs/01` §10；不要中途切換。

**Q：為什麼前後端放在同一個 repo？**
A：三人團隊需要共用型別、一次 CI、一個 PR 流程；monorepo 的協調成本最低。詳見 `docs/02` §2。

**Q：F 的模組這麼多，會不會做不完？**
A：`docs/04` 已把 P0（10/30 Demo 必須）與 P1 分開；先完成「揀貨 → 打包 → 建立派送 → 分配 → 交接 → 查詢」的主幹，再補取消、手動追蹤事件、多訂單合併等。

**Q：E 的庫存還沒好，F 怎麼開發？**
A：F 先依 `InventoryPort` 介面寫 fake／mock，UI 與狀態機可獨立開發；整合時切換成 E 的實作，G 負責契約測試。詳見 `docs/04` §6。

**Q：API 改了前端怎麼知道？**
A：以 OpenAPI 為準，執行 `pnpm api:types` 更新 `packages/shared/src/api-types.ts`；PR 必須附上變更。詳見 `docs/03` §11。

**Q：可以直接 push `main` 嗎？**
A：不行。`main` 受保護，所有變更走 PR＋CI＋1 approval。

---

## 16. 授權與貢獻

- 本專案為課程專案；如需開源，請補上 `LICENSE`。
- 貢獻流程：開 issue → 開分支 → 實作＋測試 → PR → review → squash merge。
- 有問題先在 GitHub Issue 或團隊群組提出，不要私下改 `main`。
