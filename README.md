# Logistics Management System

**COMP3500SEF Course Project** · **Group 38**

A web-based Warehouse Management System (WMS) MVP for inventory, receiving and put-away, cycle counts, order fulfilment, packing and PDF labels, dispatch and handover, delivery tracking, and customer/company self-service portals. The system is built as an npm-workspaces monorepo with **React 19 + TypeScript** on the front end and **Firebase (Auth, Firestore, Cloud Functions v2, Storage, Hosting)** on the back end.

> **Live demo:** <https://wms-phase1-prod.web.app>

---

## Group Members

| Name | Student ID |
| :--- | :--- |
| LIU YA TAO | 13791316 |
| CHANG RUI NING | 13776767 |
| LIU YI ZHEN | 13772603 |
| LO HONG CHUN | 14451159 |
| LAI CHING LAM | 13871212 |
| CHAN YAT FUNG | 13885820 |
| CHEN HEUNG KUEN | 13595679 |
| YIM PAK HIM | 14601431 |
| LIU YUE YUAN | 13806082 |

Source: [COMP3500SEF Group Project Report (Group 38)](docs/Group38-Project%20Report.docx).

---

## Project at a Glance

- **Role-based access** for Packer, Logistics Coordinator, Warehouse Manager, Warehouse Staff, Customer, Company Admin and Company Staff.
- **Inventory operations:** on-hand / reserved / available quantities, bin locations, reservations, receiving, put-away, cycle counts, stock adjustments and reconciliation.
- **Order fulfilment:** pick lists with draft saving, partial returns, packages, PDF shipping labels (Code 128 + QR) stored in Firebase Storage.
- **Dispatch:** create, assign carrier and fleet, confirm cargo handover, cancel, and record tracking events.
- **Delivery tracking:** exact search by dispatch / order / tracking number, timeline, and a Google Maps view with numbered route markers.
- **Customer portal:** shipment milestones, 6-digit pickup code, pickup location, timeline and map; customers only see their own parcels.
- **Company portal:** tenant-isolated orders and inventory, order creation with automatic stock reservation and pick-list assignment, company user management.
- **Security and audit:** Firestore rules deny direct client writes; state changes run in callable functions with validation, transactions, optimistic locking, idempotency keys and audit logs.

---

## Current Status

| Area | Status | What is delivered |
| :--- | :---: | :--- |
| Frontend | 🟢 Done | React 19 + TypeScript + Ant Design role portals; Chinese/English UI; loading, empty and error states; Playwright E2E coverage |
| Backend | 🟢 Done | 39 callable Cloud Functions (Node.js 22) for orders, fulfilment, dispatch, tracking, inventory, returns, company and user administration |
| Data | 🟢 Done | Firestore collections, composite indexes, security rules and reproducible seed data (`database/seed/seed.ts`) |
| Testing | 🟢 Done | TypeScript typecheck, 72 unit tests, 18 rules tests, API smoke suite, 15 Playwright E2E tests, GitHub Actions CI |
| Delivery | 🟢 Done | Hosting, Functions, rules and indexes deployed to `wms-phase1-prod`; live demo available |
| Delivery map | 🟡 Config needed | Map UI is implemented; a Google Maps JavaScript API key with the API enabled is required |
| Google sign-in | 🟡 Config needed | Email/password demo accounts work; Google provider must be enabled in Firebase Console for Google popup login |

---

## Key Features by Role

| Role | Main capabilities |
| :--- | :--- |
| **Packer** | View assigned pick lists, start / complete / cancel picking (with shortage reasons), save drafts, create packages, add items, seal and void packages, generate and download PDF labels |
| **Logistics Coordinator** | View PACKED orders, create / cancel dispatch orders, assign carrier and fleet, confirm cargo handover, search delivery tracking |
| **Warehouse Manager** | Operations overview, dispatch details, manual tracking events, SKU and location master data, label viewer, reservations and reconciliation, returns, cycle-count approval, stock adjustments, data inspector, user access provisioning |
| **Warehouse Staff** | Inbound receiving, put-away, cycle counts, inventory overview, delivery tracking |
| **Customer** | Personal shipment list, milestone progress, pickup code and location, tracking timeline and delivery map |
| **Company Admin** | Company orders and tracking, create orders from company stock (automatic reservation + pick list), cancel un-picked orders, company inventory operations, manage company users |
| **Company Staff** | Same company order, tracking and inventory operations as Company Admin, without user management |

Multi-role accounts are supported: an account can hold several roles and switch the active role from the header.

---

## Delivery Tracking Map

Tracking events can carry optional latitude/longitude. The map component:

- numbers events in chronological order and colours markers by status;
- draws the delivery route with direction arrows;
- opens an info window with status, location, description, time and source when a marker is clicked;
- spreads markers that share the same coordinates so every event stays selectable;
- automatically fits the visible bounds;
- shows a readable message when the Google Maps key is missing, restricted or the API is not enabled.

The same map appears in the tracking drawer, the customer parcel drawer and the dispatch detail page. Managers can enter optional latitude/longitude when adding a tracking event.

> The original report scoped live map tracking as a later enhancement. The current MVP includes a read-only tracking map built from recorded tracking events.

> **Setup:** put a Google Maps JavaScript API key in `frontend/.env` as `VITE_GOOGLE_MAPS_API_KEY`, and enable **Maps JavaScript API** (plus billing) for the key's Google Cloud project. Without a working key, the timeline still works and the map shows an explanatory notice.

---

## Architecture

```text
React 19 + Vite (frontend/)
  ├─ Ant Design + TanStack Query + React Router
  ├─ Firebase Web SDK (Auth, Firestore reads, Functions callables, Storage)
  └─ shared Zod schemas and TypeScript types (shared/)
                 │
                 ▼
Firebase project (wms-phase1-prod / demo-wms emulator)
  ├─ Firebase Auth — custom claims for roles and companyId
  ├─ Firestore — business collections, rules, indexes
  ├─ Cloud Functions v2 (backend/, Node.js 22) — all writes and workflows
  ├─ Cloud Storage — generated PDF labels
  └─ Hosting — production web build
```

All client writes are denied by Firestore rules. Business operations go through callable functions that enforce role checks, validate input with Zod, run stock updates in transactions, apply optimistic version checks and record audit entries.

### Tech Stack

| Layer | Technology |
| :--- | :--- |
| Front end | React 19, TypeScript, Vite 6, Ant Design 5, TanStack Query 5, React Router 7, Zod |
| Back end | Firebase Cloud Functions v2, Node.js 22, TypeScript |
| Data | Cloud Firestore, composite indexes, security rules |
| Auth | Firebase Authentication (Email/Password; Google optional), custom claims |
| Storage | Firebase Storage (label PDFs) |
| Hosting | Firebase Hosting |
| Testing | Vitest, Firebase Rules Unit Testing, `tsx` API smoke tests, Playwright |
| CI | GitHub Actions (typecheck, unit, build, rules + smoke, Playwright E2E) |

---

## Repository Layout

```text
.
├── .github/
│   ├── CODEOWNERS
│   ├── ISSUE_TEMPLATE/
│   ├── pull_request_template.md
│   └── workflows/
│       ├── ci.yml
│       └── deploy.yml
├── backend/                    # Cloud Functions v2 (Node.js 22)
│   ├── src/
│   │   ├── core/               # state machines, validators, domain errors
│   │   ├── inventory/          # inventory port and Firestore adapter
│   │   ├── modules/            # auth, orders, fulfilment, dispatch, inventory, returns, company
│   │   └── shared/             # roles, idempotency, error mapping
│   └── scripts/                # account maintenance scripts
├── database/                   # Firestore configuration and seed data
│   ├── firestore.rules
│   ├── firestore.indexes.json
│   ├── storage.rules
│   └── seed/                   # emulator and real-project seed data
├── docs/                       # report, technical guides, user manuals, requirements
├── frontend/                   # React application
│   └── src/
│       ├── app/                # routes and providers
│       ├── components/         # layout, TrackingMap
│       ├── features/           # auth, fulfilment, dispatch, tracking, inventory, company, admin
│       ├── i18n/               # Chinese/English strings
│       └── lib/                # Firebase, callable wrapper, formatting
├── shared/                     # Zod schemas, shared types, status constants
├── tests/
│   ├── e2e/                    # Playwright suites
│   ├── integration/            # API smoke suite
│   └── rules/                  # Firestore rules tests
├── firebase.json
├── package.json                # npm workspaces root
└── README.md
```

### Key Files & Links

| Path | Description |
| :--- | :--- |
| [`README.md`](README.md) | Project overview, status, layout and operation guide |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | CI: typecheck, unit, build, rules, smoke and Playwright |
| [`backend/src/index.ts`](backend/src/index.ts) | Cloud Functions entry point |
| [`backend/src/core/`](backend/src/core/) | Order, pick-list, package, dispatch and tracking state machines |
| [`backend/src/modules/`](backend/src/modules/) | Auth, fulfilment, dispatch, inventory, returns, company and customer callables |
| [`database/firestore.rules`](database/firestore.rules) | Role- and company-scoped Firestore access |
| [`database/firestore.indexes.json`](database/firestore.indexes.json) | Composite indexes for dispatch and tracking queries |
| [`database/seed/seed.ts`](database/seed/seed.ts) | Reproducible demo data for the emulator and production |
| [`frontend/src/app/App.tsx`](frontend/src/app/App.tsx) | React routes and role guards |
| [`frontend/src/features/`](frontend/src/features/) | Role portals, tracking map, labels and admin pages |
| [`shared/src/schemas.ts`](shared/src/schemas.ts) | Zod request contracts shared by frontend and backend |
| [`tests/e2e/`](tests/e2e/) | Playwright browser suites |
| [`playwright.config.ts`](playwright.config.ts) | E2E configuration and web-server startup |
| [`firebase.json`](firebase.json) | Functions, Hosting, Firestore rules/indexes and Storage rules |
| [`docs/Group38-Project Report.pdf`](docs/Group38-Project%20Report.pdf) | Final report (PDF) |
| [`docs/08-user-guide.md`](docs/08-user-guide.md) | End-to-end user guide |

---

## Project Report

| Format | Link | Notes |
| :--- | :--- | :--- |
| PDF | [Group38-Project Report.pdf](docs/Group38-Project%20Report.pdf) | Submission-ready report with figures, tables, references and appendices |
| Word | [Group38-Project Report.docx](docs/Group38-Project%20Report.docx) | Editable source |
| Markdown | [Group38-Project Report.md](docs/Group38-Project%20Report.md) | Viewable on GitHub |
| Original draft | [Group38-Project Report (draft).docx](docs/requirements/Group38-Project%20Report%20%28draft%29.docx) | Preserved input document |

The report follows the course structure: Abstract; introduction; requirements; design; implementation; validation and testing; evolution; conclusion; references; requirement traceability, collection summary and test-evidence appendices; and a glossary. Figures are generated from the PlantUML sources in [`docs/figures/`](docs/figures/).

## Final Presentation

Final presentation slides and the recorded walkthrough will be linked here after the 2026-12-08 presentation.

---

## Documentation

| Document | Contents |
| :--- | :--- |
| [Group 38 Project Report (PDF)](docs/Group38-Project%20Report.pdf) | Full course report: introduction, requirements, design, implementation, testing and evolution |
| [Group 38 Project Report (Word)](docs/Group38-Project%20Report.docx) | Editable report source |
| [Project Report (Markdown)](docs/Group38-Project%20Report.md) | Viewable Markdown copy of the report |
| [Tech Stack](docs/01-tech-stack.md) | Stack decisions and architecture notes |
| [Repository Structure & Git Workflow](docs/02-repo-structure-and-git-workflow.md) | Branching, commits, PR conventions |
| [API Conventions](docs/03-api-conventions.md) | Callable request/response conventions and error mapping |
| [F Module Blueprint](docs/04-f-module-blueprint.md) | Order, fulfilment, dispatch and tracking design |
| [Firebase Blueprint](docs/05-f-firebase-blueprint.md) | Collections, callables, transactions and security design |
| [Setup Checklist](docs/06-g-setup-checklist.md) | Firebase, hosting, CI and environment setup |
| [Implementation Status](docs/07-f-implementation-status.md) | Delivered features, test evidence and remaining work |
| [User Guide](docs/08-user-guide.md) | End-to-end walkthrough for warehouse, company and customer users |
| [Database README](database/README.md) | Firestore rules, indexes, storage rules and seed data |
| [Database Guide](docs/09-database-guide.md) | Firestore data model and query examples |
| [Logbook](docs/10-logbook.md) | Team logbook and milestone record |
| [Demo Checklist](docs/11-demo-checklist.md) | Step-by-step demo script |
| [Google Login Guide](docs/12-google-login.md) | Google provider and account provisioning |
| [Test Response](docs/13-h-test-response.md) | Independent test-package findings and fixes |
| [Requirements](docs/requirements/) | Original SRS and diagram source materials |
| [Warehouse/Company/Customer Manual](docs/WMS使用手冊-倉庫團隊-公司-客戶.docx) | Traditional Chinese user manual |
| [Customer/Warehouse/Company Guide](docs/WMS使用指南-客戶-倉庫內部-公司.docx) | Traditional Chinese user guide |

---

## Operation Guide

| I want to… | Go to |
| :--- | :--- |
| Check what needs installing | [Requirements](#requirements) |
| Run the free local demo | [Local demo (Firebase Emulator)](#local-demo-firebase-emulator) |
| Connect to the real Firebase project | [Production Firebase](#production-firebase) |
| Sign in with a demo account | [Demo Accounts](#demo-accounts) |
| Run the test suites | [Test Commands](#test-commands) |
| Deploy | [Deploy](#deploy) |
| Enable the delivery map | [Delivery Map Setup](#delivery-map-setup) |

### Requirements

- Node.js 22+ (`.nvmrc` is set to 22; Node 24 also works)
- npm 10+
- Java 21 for the Firestore emulator
- Firebase CLI (`firebase-tools`) for emulators and deployment
- No Docker, PostgreSQL or paid Firebase plan is required for the local demo

### Local demo (Firebase Emulator)

```bash
npm ci
npm run build           # builds backend/lib for the emulator

# terminal 1
npm run emulators       # Auth, Firestore, Functions, Storage

# terminal 2
npm run seed            # resets and seeds demo data

# terminal 3
npm run dev:web:emulator
```

Open <http://localhost:5173>. The Emulator UI runs at <http://localhost:4000>.

### Production Firebase

1. Copy `frontend/.env.example` to `frontend/.env` and fill in the Firebase Web SDK config.
2. Set `VITE_USE_EMULATOR=false` and `VITE_ENABLE_EMAIL_LOGIN=true` if the email form is needed.
3. Set `VITE_GOOGLE_MAPS_API_KEY` for the delivery map.
4. Run `npm run dev:web`.

The deployed project is `wms-phase1-prod` (see `.firebaserc`); its Web SDK config is written to the local, gitignored `frontend/.env`.

### Demo Accounts

All demo accounts use the password `Dev@12345`.

| Role | Email | Landing page |
| :--- | :--- | :--- |
| Packer | `packer@wms.local` | `/packer/pick-lists` |
| Coordinator | `coordinator@wms.local` | `/coordinator/orders` |
| Manager | `manager@wms.local` | `/manager/overview` |
| Staff | `staff@wms.local` | `/inventory` |
| Customer | `customer@wms.local` | `/customer/shipments` |
| Company Admin (MU Clothing) | `muclothing@wms.local` | `/company/orders` |
| Multi-role (Manager + Coordinator + Staff) | `multi@wms.local` | role switch in the header |

The Auth emulator also supports a mock Google account picker (Add new account → enter a seed email).

### Test Commands

```bash
npm run typecheck        # shared, functions and web
npm test                 # 72 unit tests (Vitest)
npm run build            # functions (tsup) + web (Vite)
npm run test:rules       # 18 Firestore rules tests (requires emulator)
npm run test:smoke       # API smoke suite (requires emulator + seed)
npm run test:e2e         # 15 Playwright tests (starts emulators, seeds, runs browser tests)
npm run playwright:install
```

### Seed Data Highlights

- `ORD-20261030-0001`: ALLOCATED; `PL-20261030-0001` ready to pick.
- `ORD-20261030-0003`: PACKED with two LABELED packages, ready for dispatch.
- `ORD-20261030-0004`: READY_TO_DISPATCH; `DSP-20261030-0001`.
- `ORD-20261030-0005`: DISPATCHED / IN_TRANSIT; `TRK-0002` searchable (with map coordinates).
- `ORD-20261030-0006`: ALLOCATED; demonstrates pick-list cancellation and reservation release.
- Customer demo: several parcels across PREPARING, AWAITING_PICKUP (pickup code `482913`) and DELIVERED.
- Company demo: MU Clothing orders, company-owned inventory and company users.

### Deploy

```bash
npm run build
npm run deploy:dev       # firebase deploy --project dev (wms-phase1-prod alias)
```

`deploy:dev` and `deploy:prod` both target `wms-phase1-prod` in this repository.

### Delivery Map Setup

1. Enable **Maps JavaScript API** and billing for the Google Cloud project that owns the key.
2. Restrict the key to HTTP referrers such as `http://localhost:5173/*`, `https://wms-phase1-prod.web.app/*` and `https://wms-phase1-prod.firebaseapp.com/*`.
3. Allow **Maps JavaScript API** in the key's API restrictions (or disable key restrictions for the course demo).
4. Put the key in `frontend/.env` as `VITE_GOOGLE_MAPS_API_KEY` and rebuild / redeploy if needed.

If the key is missing or blocked, the tracking timeline remains fully usable and the map shows a readable notice instead of failing silently.

---

## Testing and CI

| Level | Coverage |
| :--- | :--- |
| Typecheck | `shared`, `backend`, `frontend` |
| Unit (Vitest) | State machines, validators, tracking rules, inventory/master-data schemas, role safeguards, label PDF |
| Rules | Firestore access control for every collection and role |
| API smoke | End-to-end callable workflows against the emulator, including PDF download and inventory reconciliation |
| Browser E2E | Packer pick/package/seal, staff inventory, coordinator dispatch filters, manager master data/reservations/labels, company order creation, customer tracking, tracking + map fallback |

GitHub Actions runs typecheck, unit tests, build, rules tests and the smoke suite on pull requests and pushes to `main`; a second job runs the Playwright suite.

---

## Milestones

| Milestone | Target |
| :--- | :--- |
| Project start | 2026-10-06 |
| Mid-project demo | 2026-10-30 |
| Logbook submission | 2026-11-15 |
| Final report and presentation | 2026-12-08 |

---

## Known Limitations and Future Work

- **Google Maps** requires a configured `VITE_GOOGLE_MAPS_API_KEY` and an enabled Maps JavaScript API; the current map UI falls back to a notice otherwise.
- **Google sign-in** requires enabling the Google provider in Firebase Console; Email/Password demo accounts work without it.
- The MVP covers one warehouse; multi-warehouse routing and carrier APIs are out of scope.
- No accounting, HR, hazardous-goods rules, cold-chain telemetry or offline PDA scanning.
- PDF labels with Chinese text require `LABEL_FONT_PATH` pointing to a CJK font.
- Firestore does not provide SQL joins or full-text search; searches use exact fields and indexes.
- Branch protection and CODEOWNERS approval still need to be enabled on GitHub.
- Future work: carrier webhooks, live driver location, multi-warehouse stock, barcode scanning on handhelds and richer analytics.

---

## Contributing

- Branch from `main` using `feat/…`, `fix/…`, `docs/…` or `chore/…`.
- Keep commits focused; describe the behaviour change and the verification performed.
- Open a pull request using `.github/pull_request_template.md`; CI must pass.
- Do not commit `frontend/.env`, service-account keys or generated build output.

---

*COMP3500SEF Group 38 — course project. Not intended for production use.*
