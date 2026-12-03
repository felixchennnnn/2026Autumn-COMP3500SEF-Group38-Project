# 14 — Group 38 Contribution Plan

> **Source of truth:** `物流管理系统_9人分工表(分工总览).csv` (9-person allocation) combined with the repository modules, deliverables and test evidence.
>
> **2026-12-03 update:** the repository now follows the 9-person division below. The old E/F/G logbook (`docs/10-logbook.md`) has been removed; each member is responsible for their own individual logbook and must not copy another member's content.

## 1. Final allocation

| ID | Name | Role | Share | Repository scope | Evidence |
| :---: | :--- | :--- | :---: | :--- | :--- |
| **A** | **Liu Ya Tao** | **Team Leader + F.2** | **14%** | **F.2:** customer portal, company portal, delivery map and company integration. **Leadership:** project schedule, meeting notes, deliverable gates, architecture/integration review, GitHub and test follow-up. | `frontend/src/features/customer/`, `frontend/src/features/company/`, `frontend/src/components/TrackingMap.tsx`, `docs/08`, `docs/11`; README/report coordination |
| B | Yim Pak Him | Requirements Analyst | 8% | Functional and non-functional requirements, actors, use cases, scope and requirement traceability. | Report §1–2, Appendix A, `docs/requirements/`, `docs/04` requirements sections |
| C | Liu Yizhen | System Designer (architecture / class diagrams) | 8% | System architecture, module interfaces, class diagrams and design rationale. | Report §3.1/3.3/3.5, `docs/01`, `docs/05`, `docs/figures/architecture.*` |
| D | LO Hong Chun | System Designer (ER / sequence / data) | 8% | Firestore data model, ER/sequence views, collection fields, indexes and interface review. | Report §3.2/3.4, Appendix B, `docs/09`, `database/README.md`, `database/firestore.indexes.json` |
| E | Chang Ruining | Developer (login + inventory) | 14% | Authentication, RBAC, `allowedUsers`, multi-role claims, inventory engine, reservations, receiving, put-away, cycle counts, adjustments and reconciliation. | `backend/src/modules/auth/`, `backend/src/inventory/`, `backend/src/modules/inventory/`, `frontend/src/features/auth/`, `frontend/src/features/inventory/`, `docs/12` |
| F | Chen Heung Keun | Developer (orders + delivery tracking, **F.1**) | 18% | Backend mainline: state machines, 39 callable functions, transactions, optimistic locking, idempotency, audit, pick/pack/label, dispatch/handover and returns. | `backend/src/core/`, `backend/src/modules/fulfillment/`, `dispatch/`, `returns/`, `backend/src/shared/`, `frontend/src/features/fulfillment/`, `dispatch/`, `orders/`, `tracking/` |
| G | Lai Ching Lam | Developer (GitHub / integration) | 12% | GitHub repository, CI/deploy workflows, Firebase configuration, Firestore/Storage rules, indexes, README install/run guide, integration fixes. | `.github/`, `firebase.json`, `.firebaserc`, `database/firestore.rules`, `database/firestore.indexes.json`, `database/storage.rules`, `playwright.config.ts`, `docs/06` |
| H | Liu Yueyuan | Tester (test cases / functional testing) | 9% | Test cases for normal and abnormal paths, functional test execution, test records and fix confirmation. | `tests/`, `Member_H_Testing_Package` (18 cases), `docs/13` |
| I | Chan Yat Fung | Tester (bug tracking / regression / report) | 9% | Bug list, regression after fixes, test-report material and final demo verification. | `docs/13` H-09/H-14 regression, `docs/11` demo checklist, final demo |

**Total: 14 + 8 + 8 + 8 + 14 + 18 + 12 + 9 + 9 = 100%.**

## 2. Boundaries

- **A (F.2)** owns the customer portal, company portal, `TrackingMap` and company integration. **F (F.1)** owns the order / pick / pack / dispatch / tracking backend and the internal operations pages. The two layers do not overlap.
- **E** owns the inventory engine and inventory UI. **F (F.1)** consumes the inventory port during handover and does not re-implement inventory.
- **C** focuses on architecture and module interfaces. **D** focuses on the data model, ER/sequence views and collection/index design. Both review the design together.
- **G** owns the deployment and CI implementation of rules/indexes; **D** owns the data-model and index content.
- **H** owns test-case design and functional execution. **I** owns bug tracking, regression, test-report material and final demo verification.
- **B** owns requirements and use-case documentation; **A** coordinates the project and owns F.2; **C/D** own design; **E/F/G** own development.

## 3. Evidence map

| Area | Primary files | Verification |
| :--- | :--- | :--- |
| Authentication / RBAC | `backend/src/modules/auth/`, `shared/src/roles.ts`, `frontend/src/features/auth/`, `admin/AllowedUsersPage.tsx` | Unit tests, rules tests, E2E role switching, H package |
| Inventory | `backend/src/inventory/`, `backend/src/modules/inventory/`, `frontend/src/features/inventory/` | Unit tests, API smoke, E2E staff inventory |
| Orders / fulfilment | `backend/src/core/`, `backend/src/modules/fulfillment/`, `frontend/src/features/fulfillment/` | State-machine unit tests, smoke, E2E packer flow |
| Dispatch / tracking | `backend/src/modules/dispatch/`, `frontend/src/features/dispatch/`, `tracking/` | Smoke, E2E dispatch filters, tracking map fallback |
| Customer / company | `frontend/src/features/customer/`, `company/`, `backend/src/modules/company/`, `customer/` | E2E customer/company flows |
| Data / seed | `database/`, `docs/09` | Seed, indexes, reconciliation smoke |
| CI / deployment | `.github/`, `firebase.json`, `database/*.rules` | GitHub Actions runs, Hosting deployment |
| Report / docs | `README.md`, `docs/`, `docs/figures/` | Report PDF, README links |

## 4. Report and logbook rules

- The course allocation table states that the **Project Report is a collective deliverable with a 1000-word limit** (source code excluded). The current 21-page report is the detailed working report; a condensed submission version is still required.
- The **Project Logbook is an individual deliverable**. Every member A–I writes their own logbook. No shared templates are stored in this repository, and members must not copy each other's content.
- GitHub contributors are intentionally limited to `felixchennnnn`; individual contribution claims rely on this plan, the report evidence and each member's own logbook, not on commit authors.

## 5. Change history

| Date | Change |
| :--- | :--- |
| 2026-12-03 | Replaced the old E/F/G allocation with the 9-person A–I plan; removed `docs/10-logbook.md`; added this plan. |
