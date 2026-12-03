# Project Report

## Logistics Management System

**COMP3500SEF — Group 38**

Hong Kong Metropolitan University

2026-12-08

### Team Members

| ID | Name | Student ID |
| :---: | :--- | :--- |
| A | Liu Ya Tao | 13791316 |
| B | Yim Pak Him | 14601431 |
| C | Liu Yizhen | 13772603 |
| D | LO Hong Chun | 14451159 |
| E | Chang Ruining | 13776767 |
| F | Chen Heung Kuen | 13595679 |
| G | Lai Ching Lam | 13871212 |
| H | Liu Yueyuan | 13806082 |
| I | Chan Yat Fung | 13885820 |

<!-- pagebreak -->

## Abstract

Manual stock counts, spreadsheet hand-offs and paper delivery notes leave warehouses with stale inventory, slow order packing and weak accountability for stock movements. This report documents the Logistics Management System MVP delivered by Group 38 in COMP3500SEF. The system is a browser application built with React 19 and TypeScript, backed by Firebase Authentication, Cloud Firestore, Cloud Functions v2 (Node.js 22), Cloud Storage and Firebase Hosting. It supports role-based access for warehouse staff, packers, logistics coordinators, managers, customers and company users; inventory and bin tracking; receiving, put-away, cycle counts, reservations and stock adjustments; order picking, packing and PDF shipping labels; dispatch creation, carrier assignment and cargo handover; delivery tracking with a read-only map; and customer and company self-service portals. The delivered codebase contains 39 callable functions, shared Zod contracts and a Firestore security model that denies direct client writes. Automated verification at the time of writing covers 72 unit tests, 18 Firestore rules tests, an API smoke suite and 17 Playwright browser tests; CI runs the same gates on every pull request and push to `main`. An independent test package of 18 cases reported 16 passes and 2 failures caused by production role data rather than code logic; both were fixed and regression-tested. The report examines requirements, design, implementation, validation and planned evolution, and states the limitations of the current MVP explicitly.

## 1. Introduction

### 1.1 Problem

Warehouses often struggle with wrong stock counts, slow order packing and high running costs. When staff update stock manually or use separate tools, items can run out unexpectedly, orders get mixed up and it is hard to see who made changes. Handing off tasks between warehouse workers, packers, delivery coordinators and partner companies also causes delays and mistakes. The project replaces that fragmented process with one system that keeps stock numbers accurate and makes daily warehouse work smoother.

### 1.2 Scope

This project builds the first version of a Logistics Management System, focusing on daily warehouse tasks through a web application. Users can track items and shelf locations, record incoming stock, move items to shelves, count stock, pack orders, print shipping labels, manage deliveries, and view order status for customers and partner companies with clear user permissions.

The delivered MVP includes a read-only delivery tracking map built from recorded tracking events; live vehicle GPS and carrier webhooks remain out of scope. Full business tools such as accounting and human resources, hazardous-goods rules and offline handheld scanning are also left for later, as stated in the original project scope.

### 1.3 Process Model

The team followed a waterfall model, moving from planning and design to building, testing and launch. Warehouse rules, user permissions and stock updates needed to be clear before coding started, so completing requirements and design first kept the team aligned and reduced late changes. Writing decisions down early made it easier to verify features and protect data before the final presentation.

### 1.4 Report Structure

Section 2 defines the functional and non-functional requirements. Section 3 presents the architecture, data design, workflows, state models and UI trade-offs. Section 4 describes the implementation of each module and the security controls. Section 5 reports the automated and manual verification results. Section 6 reflects on challenges, limitations and the evolution plan, and Section 7 concludes.

### 1.5 Team Roles and Contributions

The project follows the course's 9-person allocation table. The full scope, repository evidence, boundaries and percentages are maintained in [`14-contribution-plan.md`](14-contribution-plan.md).

| ID | Name | Role | Share |
| :---: | :--- | :--- | :---: |
| A | Liu Ya Tao | Team Leader + F.2 | 14% |
| B | Yim Pak Him | Requirements Analyst | 8% |
| C | Liu Yizhen | System Designer (architecture) | 8% |
| D | LO Hong Chun | System Designer (data) | 8% |
| E | Chang Ruining | Developer (login + inventory) | 14% |
| F | Chen Heung Kuen | Developer (orders + tracking, F.1) | 18% |
| G | Lai Ching Lam | Developer (GitHub / integration) | 12% |
| H | Liu Yueyuan | Tester (test cases) | 9% |
| I | Chan Yat Fung | Tester (bug / regression) | 9% |

| Report area | Owner |
| :--- | :--- |
| Requirements and actors (§1–2, Appendix A) | B — Yim Pak Him |
| Architecture and module interfaces (§3.1/3.3/3.5) | C — Liu Yizhen |
| Data model and state models (§3.2/3.4, Appendix B) | D — LO Hong Chun with F.1 |
| Authentication and inventory (§4.2/4.3) | E — Chang Ruining |
| Orders, labels, dispatch and returns (§4.4/4.5/4.7 backend) | F — Chen Heung Kuen (F.1) |
| Customer/company portals and tracking map (§4.6/4.7 UI) | A — Liu Ya Tao (F.2) |
| Security, environments and CI/CD (§4.8/4.9) | E, F.1 and G |
| Testing and regression (§5) | H — Liu Yueyuan and I — Chan Yat Fung |

## 2. Software Specification and Requirements Engineering

### 2.1 Stakeholders and Actors

Requirements were elicited from the warehouse workflow and from the four actor groups defined by the course specification. Two additional portal roles were introduced because customers and partner companies need scoped visibility without access to internal collections.

| Actor | Primary needs |
| :--- | :--- |
| Warehouse Manager | Configure master data and user access, approve cycle counts and adjustments, monitor operations, audit stock changes |
| Warehouse Staff | Receive inbound stock, put away to bins, count stock, view inventory and tracking |
| Packer | Receive assigned pick lists, pick and pack orders, generate and reprint labels |
| Logistics Coordinator | Create dispatch orders, assign carriers and fleets, confirm handover, track deliveries |
| Customer | View only their own parcels, milestones, pickup code, timeline and map |
| Company Admin / Staff | View and create orders for their own company, manage company inventory and (Admin only) company users |

### 2.2 Functional Requirements

| ID | Requirement | MVP status |
| :--- | :--- | :--- |
| FR-1 | Authenticate users and enforce role-based access, including multi-role accounts and manager-provisioned access | Delivered |
| FR-2 | Maintain SKU and bin master data with active flags, unique barcodes and optimistic version checks | Delivered |
| FR-3 | Track inventory as on-hand, reserved and available, with physical bin balances and stock movements | Delivered |
| FR-4 | Receive inbound stock, put away to a bin and reject invalid or over-quantity movements | Delivered |
| FR-5 | Run cycle counts and stock adjustments with approval, discrepancy handling and audit logs | Delivered |
| FR-6 | Create orders, reserve stock atomically and release reservations on cancellation | Delivered |
| FR-7 | Generate and assign pick lists, support short picks and save/restore picker drafts | Delivered |
| FR-8 | Pack items into packages, seal/void packages and generate PDF shipping labels | Delivered |
| FR-9 | Create dispatch orders, assign carrier/fleet, confirm handover and cancel before handover | Delivered |
| FR-10 | Record and search tracking events; show a timeline and a read-only map | Delivered (map requires a Maps API key) |
| FR-11 | Provide a customer portal that exposes only the signed-in customer's parcels, pickup code and timeline | Delivered |
| FR-12 | Provide a company portal with tenant isolation, company orders, company inventory and company sub-users | Delivered |
| FR-13 | Record audit logs and stock movements for every state-changing operation | Delivered |
| FR-14 | Support partial and full returns from a dispatch | Delivered |
| FR-15 | Support exception and compensation flows: cancel pick list, cancel dispatch, void package, release reservation | Delivered |

### 2.3 Non-Functional Requirements

| ID | Quality attribute | Target and implementation |
| :--- | :--- | :--- |
| NFR-1 | Data isolation | Firestore rules restrict reads by role and company; clients cannot write directly |
| NFR-2 | Consistency | Stock changes run in Firestore transactions with optimistic version checks |
| NFR-3 | Idempotency | Write callables accept idempotency keys; duplicate requests do not repeat stock changes |
| NFR-4 | Auditability | Every stock and workflow change writes an audit log or stock movement |
| NFR-5 | Usability | Role-specific landing pages, Chinese/English labels, loading/empty/error states, drawers instead of page reloads |
| NFR-6 | Testability | Shared Zod schemas, pure state machines, unit tests, rules tests, API smoke and browser E2E |
| NFR-7 | Reproducibility | Firebase Emulator Suite, deterministic seed script and npm workspaces lockfile |
| NFR-8 | Portability | Modern browsers; no native installation for end users |
| NFR-9 | Security | Firebase Auth custom claims, callable validation, rules, Storage rules and restricted API keys |
| NFR-10 | Maintainability | Modular backend (`core`, `inventory`, `modules`, `shared`), feature-based frontend and central documentation |

### 2.4 Scope Decisions

Several requirements were deliberately deferred: multi-warehouse stock, carrier APIs and live GPS, offline PDA scanning, hazardous-goods and cold-chain rules, accounting, HR and full-text search. The initial blueprint proposed NestJS, PostgreSQL and Prisma; the team moved to Firebase after the first design review to reduce infrastructure work and because the course project needed a browser MVP within the term. The trade-offs of that decision are discussed in Section 3.6.

## 3. Software Design

### 3.1 System Architecture

The system is an npm-workspaces monorepo with four workspaces: `frontend/`, `backend/`, `shared/` and the root test and database folders. The browser uses the Firebase Web SDK for authentication and role-scoped Firestore reads, and calls Cloud Functions for every write. Cloud Functions run with the Admin SDK, perform validation and transactions, write audit entries and return typed results. Figure 1 shows the component view.

![Figure 1 — System architecture](figures/architecture.png)

This is a three-tier client–server design: presentation (React), application services (callable functions) and persistence (Firestore, Storage). Firebase Auth supplies the identity and custom claims; Hosting serves the production build.

### 3.2 Data Design

Firestore is the system of record. The document model uses top-level collections for business entities and subcollections for line items and tracking events. Denormalised fields (`orderNo`, `companyName`, `skuCode`) avoid joins; composite indexes support the dispatch and tracking queries. Table 1 summarises the main collections; Appendix B lists them in full.

**Table 1 — Main Firestore collections**

| Collection | Purpose |
| :--- | :--- |
| `users`, `allowedUsers` | Profile and manager-provisioned access records |
| `orders` / `orders/{orderNo}/items` | Order header and line items |
| `pickLists` / `items`, `drafts` | Picking work and saved picker drafts |
| `packages` / `items`, `labels` | Packages, contents and generated label metadata |
| `dispatchOrders` / `packages`, `trackingEvents` | Dispatch header, package links and event log |
| `cargoHandovers`, `returns` | Handover evidence and return records |
| `skus`, `locations` | Master data with active flags and capacities |
| `inventory`, `inventoryLocations` | On-hand/reserved/available totals and bin quantities |
| `reservations`, `inboundReceipts`, `cycleCounts`, `stockAdjustments`, `stockMovements` | Inventory lifecycle and audit |
| `carriers`, `fleets` | Carrier and vehicle master data |
| `auditLogs`, `idempotencyKeys`, `uniqueKeys`, `counters` | Audit, replay protection and human-readable numbering |

Firestore has no joins or full-text search. Queries are exact-match and indexed; the UI provides exact searches by dispatch, order or tracking number rather than free-text search.

### 3.3 Core Interaction Flows

1. **Order creation and reservation.** A company or internal user submits an order. The callable validates the items, checks available stock, reserves quantities and creates the order and pick list in one transaction.
2. **Picking and packing.** The packer starts the assigned pick list, records picked and short quantities, saves drafts if interrupted, then creates and seals one or more packages.
3. **Label generation.** `generateLabel` renders a PDF with Code 128 and QR content, stores it in Cloud Storage and records its path in the label document.
4. **Dispatch and handover.** The coordinator creates a dispatch for labeled packages, assigns a carrier and fleet, then confirms cargo handover. Handover consumes the reservation and deducts on-hand inventory.
5. **Tracking.** Managers add tracking events (optionally with latitude/longitude); the customer and internal tracking pages search by dispatch/order/tracking number and render a timeline and map.
6. **Returns.** A manager records partial or full returns against a dispatch; quantities return to a bin and a stock movement is written.

### 3.4 State Models

Order, pick-list, package, dispatch and reservation statuses are modelled as explicit state machines in `backend/src/core/`. Invalid transitions are rejected before any write. Table 2 lists the main status sets and Figure 2 shows the end-to-end order and dispatch lifecycle.

**Table 2 — Main state sets**

| Entity | Status progression |
| :--- | :--- |
| Order | `CREATED → ALLOCATED → PICKING → PICKED → PACKED → READY_TO_DISPATCH → DISPATCHED → DELIVERED`, plus `CANCELLED`, `EXCEPTION`, `RETURNED` |
| Pick list | `ASSIGNED → IN_PROGRESS → COMPLETED`, plus `CANCELLED` |
| Package | `OPEN → PACKED → LABELED`, plus `VOID` |
| Dispatch | `CREATED → ASSIGNED → HANDED_OVER → IN_TRANSIT → AWAITING_PICKUP → DELIVERED`, plus `EXCEPTION`, `RETURNED`, `CANCELLED` |
| Reservation | `ACTIVE → CONSUMED` or `RELEASED` |

![Figure 2 — Order fulfilment and dispatch lifecycle](figures/fulfilment-state.png)

### 3.5 UI and UX Design

The frontend is organised by role and feature: packer, coordinator, manager, staff, customer and company portals. Ant Design provides tables, forms, drawers, timelines and tags; TanStack Query handles caching and loading/error states. The interface supports Chinese and English, and the header allows a multi-role account to switch its active role. Sensitive fields (driver phone, unit costs) are not exposed to packers or customers. The customer portal uses a mobile-friendly card list and a large pickup-code panel, while internal users work with dense tables and drawers.

### 3.6 Key Design Trade-offs

| Decision | Chosen approach | Rationale and cost |
| :--- | :--- | :--- |
| Backend platform | Firebase callables instead of NestJS + PostgreSQL | Faster delivery, managed auth, real-time database and hosting; cost is reduced SQL query flexibility |
| Write path | All writes through callables; rules deny client writes | Central validation, transactions and audit; cost is a larger server surface and function cold starts |
| Data model | Document collections with denormalised fields | Simple scaling and per-document rules; cost is the absence of joins and the need for composite indexes |
| Inventory consistency | Transactions + optimistic `version` + idempotency keys | Prevents overselling and duplicate handovers; cost is more complex callables |
| Tracking map | Google Maps JavaScript API, optional key | Visual route and event markers; when the key is unset the timeline still works |
| Labels | Server-side PDFKit with Code 128 and QR | Consistent output and Storage integration; CJK text needs a configured font |

## 4. Software Implementation

### 4.1 Repository and Module Organisation

The repository separates presentation, backend services, shared contracts, database assets and tests:

| Path | Responsibility |
| :--- | :--- |
| `frontend/src/` | React application: auth, fulfilment, dispatch, tracking, inventory, company, admin, i18n and shared UI |
| `backend/src/core/` | Pure state machines, validators, tracking rules and domain errors |
| `backend/src/inventory/` | `InventoryPort` contract and Firestore implementation |
| `backend/src/modules/` | Auth, fulfilment, dispatch, inventory, master data, returns, company and customer callables |
| `backend/src/shared/` | Firestore/Storage helpers, roles, idempotency, audit and error mapping |
| `shared/src/` | Zod request schemas, types, role/status constants and error codes |
| `database/` | Firestore rules, indexes, Storage rules and seed data |
| `tests/` | Rules tests, API smoke suite and Playwright E2E |

### 4.2 Authentication and Authorisation

Firebase Authentication provides Email/Password and, when enabled in the Firebase Console, Google sign-in. A custom claim carries the active role and, where relevant, `companyId`. `syncMyRole` treats `allowedUsers/{email}` as the source of truth and rewrites both `role` and `roles` claims; customers with a verified email can self-provision as `CUSTOMER`, while staff and company roles must be created by a manager. A safeguard prevents removing or deactivating the last active `PACKER`, which would otherwise make company order creation fail with `NO_PACKER_AVAILABLE`.

Firestore rules deny all direct client writes. Reads are scoped by role: a packer may read only assigned pick lists, a customer only their own orders and parcels, and a company only documents carrying its `companyId`. Managers and selected staff can read the collections required by their portals.

### 4.3 Inventory and Reservation Engine

Inventory is represented by `onHand`, `reserved` and `available`, plus per-bin quantities in `inventoryLocations`. The `InventoryPort` abstraction allows the callables to use a transactional Firestore adapter and a deterministic fake in unit tests. Receiving writes an `inboundReceipts` document and a stock movement; put-away moves quantity from the receiving bin to a target bin; cycle counts require manager approval before adjusting stock; adjustments support positive and negative deltas with a reason and an idempotency key.

Reservations are created when an order is placed, released when an order or pick list is cancelled, and consumed at handover. `reconcileInventory` compares the inventory totals, per-bin balances and active reservations and can apply corrections. Every mutation writes an audit entry.

### 4.4 Order Fulfilment, Packages and Labels

Pick lists are generated from order items grouped by bin. Packers can start, complete or cancel a pick list, record shortage reasons (out of stock, damaged, missing, empty location or other) and save a draft per user. Completing a pick list updates the order to `PICKED`; short picks reduce the packed quantity rather than silently losing the discrepancy.

Packages are created from picked items. `sealPackage` marks the package `PACKED`; `generateLabel` renders a PDF using PDFKit, Code 128 and QR, uploads it to Storage and records the path. Labels include the dispatch number and a de-identified destination. `voidPackage` is allowed only before dispatch and releases the package quantities and label.

### 4.5 Dispatch, Handover and Returns

A dispatch can be created once an order is `PACKED` and all labeled packages are available. The coordinator assigns a carrier and fleet; `confirmHandover` records the receiver, optional discrepancy note and timestamp, consumes the reservation and deducts on-hand stock. Dispatch search supports exact filters by status, fleet and date with cursor pagination. Cancellation is allowed before handover and restores the order and package locks. Returns are recorded per dispatch; the manager states the returned quantity, destination bin and reason. Partial returns keep the order open; a full return marks the dispatch and order `RETURNED`.

### 4.6 Customer and Company Portals

`listMyShipments` returns only the caller's parcels, enriched with a simplified milestone, pickup code, pickup location, timeline and map coordinates. A 6-digit pickup code is shown once the parcel is awaiting pickup. The company portal uses `listCompanyOrders`, `listCompanyInventory`, `createCompanyOrder`, `cancelCompanyOrder`, `createCompanyUser` and `setCompanyUserActive`; every query is constrained by the caller's `companyId`, and company users cannot read another tenant or internal warehouse data.

### 4.7 Tracking and Map

Tracking events are stored in `dispatchOrders/{dispatchNo}/trackingEvents` with status, location, optional coordinates, description, timestamp, source and external event id. Managers add events manually; the customer and internal tracking pages search by dispatch, order or tracking number. The React map component loads the Google Maps JavaScript API, numbers markers in time order, colours them by status, draws the route with direction arrows, opens an event info window and spreads markers that share coordinates. If the API key is missing or restricted, the timeline remains usable and the page shows a readable notice.

### 4.8 Security Controls

**Table 3 — Implemented security controls**

| Control | Where | What it prevents |
| :--- | :--- | :--- |
| Firebase Authentication + custom claims | All protected routes and callables | Unauthenticated actions and role confusion |
| Firestore rules with role and company filters | Database | Cross-tenant reads and direct client writes |
| Zod request schemas | Every callable | Malformed or out-of-range input |
| Firestore transactions | Inventory, dispatch, handover and returns | Overselling and partial writes |
| Optimistic `version` checks | State-changing documents | Lost updates from concurrent editors |
| Idempotency keys and unique keys | Dispatch, handover, returns, receipts, adjustments | Duplicate submissions and duplicate stock changes |
| Audit logs and stock movements | All state changes | Unaccountable stock changes |
| Storage rules and key restrictions | Label PDFs and Google Maps | Unauthorised file access and key misuse |

### 4.9 Environments, Seeds and CI/CD

The emulator environment (`demo-wms`) runs Auth, Firestore, Functions and Storage locally; `seed/seed.ts` resets the data and creates demo accounts, orders, packages, dispatches, tracking coordinates and labels. The production environment (`wms-phase1-prod`) has Hosting, 39 functions, Firestore rules/indexes and Storage rules deployed. GitHub Actions runs typecheck, unit tests, build, rules tests and the smoke suite on pull requests and `main`; a second job runs the Playwright suite. Deployment is manual through `firebase deploy` with the project aliases in `.firebaserc`.

## 5. Software Validation and Testing

### 5.1 Verification Strategy

Verification follows the requirement layers: pure unit tests for state machines, validators and role safeguards; rules tests for access control; an API smoke suite for multi-step workflows against the emulator; and Playwright for browser workflows. Liu Yueyuan's independent test package (Tester H) provides a black-box check of the deployed system against 18 use cases. CI repeats the automated gates on every change.

### 5.2 Automated Results

**Table 4 — Automated verification at the time of writing**

| Gate | Command | Result |
| :--- | :--- | :--- |
| TypeScript typecheck | `npm run typecheck` | Pass (shared, backend, frontend) |
| Unit tests | `npm test` | 72 / 72 pass |
| Production build | `npm run build` | Pass |
| Firestore rules | `npm run test:rules` | 18 / 18 pass |
| API smoke | `npm run test:smoke` | Pass (order → package → dispatch → handover, inventory, PDF, master data, exceptions, user access) |
| Browser E2E | `npm run test:e2e` | 17 / 17 pass |
| CI | GitHub Actions `ci.yml` | `test` and `e2e` jobs pass |

The E2E suite covers the packer pick/package/seal flow, staff inventory operations, coordinator dispatch filters, manager master data, reservations and labels, company order creation, customer tracking, the tracking timeline/map fallback, localized invalid-email feedback and the dispatched-package void guard.

### 5.3 Independent Test Package

Liu Yueyuan (Tester H) executed 18 black-box cases against the deployed site on 2026-11-30. Sixteen passed. Two failed: H-09 (the packer account displayed `COMPANY_STAFF`) and H-14 (company order creation returned `NO_PACKER_AVAILABLE`). Both traced to the same production data issue: `allowedUsers/packer@wms.local` had been changed to a company staff role, leaving no active packer, so `createCompanyOrder` correctly rejected the request. The codebase and seed still defined the account as `PACKER`.

The fix combined data repair and code hardening: `syncMyRole` now rewrites role and roles claims from `allowedUsers`; `upsertAllowedUser` refuses to remove the last active packer (`LAST_PACKER_ROLE`); the frontend translates callable reasons into readable messages; and a repair script plus regression tests were added. The production account was repaired and the fixes were deployed. A re-test by Liu Yueyuan is pending at the time of writing.

**Table 5 — Independent test package outcome**

| Result | Cases | Notes |
| :--- | :---: | :--- |
| Passed | 16 | Authentication, inventory, packer, dispatch and company flows except the two cases below |
| Failed H-09 | 1 | Packer account displayed `COMPANY_STAFF` instead of `PACKER` |
| Failed H-14 | 1 | `createCompanyOrder` returned `NO_PACKER_AVAILABLE` because no active packer existed |
| Total | 18 | Both failures share one production role-data root cause; fixed and regression-tested, re-test pending |

### 5.4 Requirement Verification

Appendix A maps each functional requirement to its implementation and to at least one automated or manual verification artifact. The mapping confirms that all in-scope functional requirements have evidence; deferred items are explicitly listed in Section 2.4 and Section 6.

### 5.5 Limitations of the Verification

The automated suite uses the Firebase emulator; it does not reproduce every production configuration (for example, Google sign-in provider state and Google Maps key restrictions). No formal load or stress test was performed; the API smoke and E2E suites verify correctness rather than throughput. The independent test package was executed before the final role fix, so its two failures are documented as fixed but not yet re-tested by the same tester. These limitations are recorded rather than hidden.

## 6. Software Evolution

### 6.1 Challenges and Schedule Shifts

The main technical challenges were: enabling Firebase Auth providers and deploying Functions on the Blaze plan; keeping custom claims in sync after manager edits (the root cause of H-09/H-14); handling Firestore's lack of joins and full-text search with indexes and exact searches; generating CJK-capable PDF labels; and activating the Google Maps JavaScript API key with the correct restrictions. The team also had to align the initial NestJS/PostgreSQL blueprint with the final Firebase implementation and update the documentation and tests accordingly.

Schedule shifts included delaying the Google provider enablement to the Console step, moving the map key setup to the final week, and re-running the independent test package after the role fix. These shifts did not change the MVP scope.

### 6.2 Current Limitations

- One warehouse; no multi-warehouse routing or stock transfer.
- No offline PDA mode, barcode scanner integration or mobile app.
- No accounting, HR, hazardous-goods rules or cold-chain telemetry.
- No carrier API, live driver GPS or electronic signature capture.
- Google sign-in requires the provider to be enabled in the Firebase Console.
- The tracking map requires a Google Maps JavaScript API key with the API and billing enabled.
- Firestore does not support joins or full-text search; searches are exact-match.
- Demo accounts use a shared password; production demo data must be handled carefully.

### 6.3 Maintenance Plan

The maintenance workflow is: keep the emulator seed reproducible, run the CI gates on every change, deploy Functions/Hosting/rules/indexes together, and use the repair script when account role data drifts. The documentation set in `docs/` records the data model, callable contracts, user guide and test response. Future operational work should add App Check, rate limiting, backups, monitoring and alerting.

### 6.4 Future Roadmap

1. **Functional:** multi-warehouse stock, carrier webhooks, live driver location, courier mobile view, barcode scanning, richer cycle-count scheduling.
2. **Architectural:** split high-volume reporting into a read model, add background jobs for label rendering and carrier synchronization, and evaluate a relational store for analytics.
3. **Process:** automated load and failure-injection tests, structured logging, dashboards and a formal release checklist.

## 7. Conclusion

The delivered Logistics Management System supports the core warehouse loop: inventory visibility, atomic reservations, picking and packing, PDF labels, dispatch and handover, returns and delivery tracking, with role-scoped portals for customers and companies. The codebase is backed by reproducible seed data, 72 unit tests, 18 rules tests, an API smoke suite, 17 browser tests and a CI pipeline. The independent test package exposed a real production data problem, and the team fixed both the data and the underlying claim-synchronisation weakness. The system remains an MVP: multi-warehouse operations, offline scanning, carrier integration, live GPS and advanced compliance features lie outside this release. The project demonstrates how a clear requirement set and explicit scope decisions flow through design, implementation, verification and an actionable evolution plan.

## References

[1] I. Sommerville, *Software Engineering*, 10th ed. Harlow, U.K.: Pearson, 2016.

[2] React Team, "React documentation," 2026. [Online]. Available: <https://react.dev>

[3] Google, "Cloud Firestore documentation," Firebase, 2026. [Online]. Available: <https://firebase.google.com/docs/firestore>

[4] Google, "Call functions from your app," Firebase, 2026. [Online]. Available: <https://firebase.google.com/docs/functions/callable>

[5] Google, "Security Rules," Firebase, 2026. [Online]. Available: <https://firebase.google.com/docs/rules>

[6] OWASP Foundation, "OWASP Application Security Verification Standard," 2026. [Online]. Available: <https://owasp.org/www-project-application-security-verification-standard/>

[7] Microsoft, "Playwright documentation," 2026. [Online]. Available: <https://playwright.dev>

[8] Ant Design Team, "Ant Design 5 documentation," 2026. [Online]. Available: <https://ant.design>

[9] Google, "Maps JavaScript API documentation," 2026. [Online]. Available: <https://developers.google.com/maps/documentation/javascript>

[10] ISO/IEC 25010:2011, *Systems and software Quality Requirements and Evaluation (SQuaRE) — System and software quality models*, ISO, 2011.

## Appendix A — Requirement Traceability

| Requirement | Implementation | Verification evidence |
| :--- | :--- | :--- |
| FR-1 Authentication and RBAC | `syncMyRole`, `allowedUsers`, custom claims, route guards | Unit tests, rules tests, E2E role switching, H package |
| FR-2 Master data | `upsertSku`, `upsertLocation`, master-data pages | Unit tests, API smoke, E2E manager flow |
| FR-3 Inventory totals and bins | `InventoryPort`, `inventory`, `inventoryLocations` | Unit tests, smoke, E2E inventory page |
| FR-4 Receiving and put-away | `receiveInbound`, `putAway` | Unit tests, smoke |
| FR-5 Cycle counts and adjustments | `submitCycleCount`, `approveCycleCount`, `adjustStock` | Unit tests, smoke |
| FR-6 Orders and reservations | `reserveOrder`, `releaseReservation`, company order callable | Smoke, unit tests, E2E company order |
| FR-7 Pick lists and drafts | `startPickList`, `completePickList`, `savePickListDraft`, `cancelPickList` | E2E packer flow, unit state-machine tests |
| FR-8 Packages and labels | `createPackage`, `sealPackage`, `voidPackage`, `generateLabel` | Smoke PDF download, E2E pack/seal |
| FR-9 Dispatch and handover | `createDispatch`, `assignCarrierFleet`, `confirmHandover`, `cancelDispatch` | Smoke, unit tests, E2E filters |
| FR-10 Tracking and map | `addTrackingEvent`, `searchDispatches`, `TrackingMap` | E2E tracking + map fallback, unit tracking rules |
| FR-11 Customer portal | `listMyShipments`, customer pages | E2E customer flow |
| FR-12 Company portal | Company callables and pages | E2E company order and inventory |
| FR-13 Audit and movements | `auditLogs`, `stockMovements` | Smoke, unit tests |
| FR-14 Returns | `createReturn` | Smoke, unit tests |
| FR-15 Exceptions | Cancel/void/release callables | Unit tests, E2E, H package |

## Appendix B — Firestore Collection Summary

| Collection | Key fields |
| :--- | :--- |
| `users`, `allowedUsers` | `email`, `role`, `roles`, `companyId`, `active`, `selfProvisioned` |
| `orders` | `orderNo`, `status`, `customerName`, `customerEmail`, `companyId`, `version` |
| `pickLists` | `orderNo`, `assigneeId`, `status`, `version` |
| `packages` | `orderNo`, `status`, `note`, `version`, `sealedAt` |
| `labels` | `barcode`, `format`, `pdfPath`, `pdfSize`, `reprintCount` |
| `dispatchOrders` | `orderNo`, `status`, `carrierId`, `fleetId`, `pickupAt`, `trackingNo`, `version` |
| `trackingEvents` | `status`, `location`, `lat`, `lng`, `occurredAt`, `source`, `externalEventId` |
| `cargoHandovers` | `receiverName`, `handoverAt`, `hasDiscrepancy`, `discrepancyNote` |
| `returns` | `dispatchNo`, `items`, `reason`, `fullyReturned`, `returnedAt` |
| `inventory`, `inventoryLocations` | `onHand`, `reserved`, `available`, `qty`, `locationCode` |
| `reservations` | `orderNo`, `status`, `items` |
| `inboundReceipts` | `receiptNo`, `skuId`, `qty`, `putAwayQty`, `locationCode`, `status` |
| `cycleCounts` | `countId`, `skuId`, `systemQty`, `countedQty`, `difference`, `status` |
| `stockAdjustments`, `stockMovements` | `skuId`, `qtyDelta`/`type`, `reason`, `refId`, `before`, `after` |
| `skus`, `locations` | `name`, `barcode`, `uom`, `zone`, `aisle`, `capacity`, `active` |
| `carriers`, `fleets` | `name`, `carrierId`, `plateNo`, `driverName`, `active` |
| `auditLogs` | `action`, `entityType`, `entityId`, `actorRole`, `createdAt` |

## Appendix C — Test Evidence

| Artifact | Location |
| :--- | :--- |
| Unit tests | `backend/src/**/*.spec.ts` — 72 tests |
| Firestore rules tests | `tests/rules/firestore.rules.test.ts` — 18 tests |
| API smoke suite | `tests/integration/smoke.ts` |
| Browser E2E | `tests/e2e/` — 17 tests |
| CI workflow | `.github/workflows/ci.yml` |
| Independent test package response | `docs/13-h-test-response.md` |

## Glossary

**Callable function** — A Cloud Functions HTTPS endpoint invoked from the Firebase client SDK; used here for every write operation.

**Firestore transaction** — A set of reads and writes executed atomically; used to reserve, consume and adjust stock without overselling.

**Idempotency key** — A client-generated key that lets the backend detect and ignore duplicate submissions.

**Optimistic locking** — A `version` field checked on update so concurrent editors cannot silently overwrite each other.

**Pick list** — The work document that tells a packer which SKU quantities to collect from which bins.

**Put-away** — Moving received stock from a receiving location to its storage bin.

**Reservation** — A hold on available stock for an order before physical dispatch.

**RBAC** — Role-based access control, implemented with Firebase custom claims and Firestore rules.

**WMS** — Warehouse Management System; the scope of this project.

---

*This report is a working submission draft for COMP3500SEF Group 38. Figures are generated from the PlantUML sources in `docs/figures/`; test counts reflect the repository state at the time of writing (2026-12-08).*
