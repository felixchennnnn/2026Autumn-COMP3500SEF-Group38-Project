# Database

Cloud Firestore is the system of record; Firebase Storage holds generated label PDFs. This folder keeps the security rules, indexes and seed data that belong to the data layer.

| Path | Purpose |
| :--- | :--- |
| [`firestore.rules`](firestore.rules) | Firestore security rules. Client writes are denied; business operations go through callable functions. |
| [`firestore.indexes.json`](firestore.indexes.json) | Composite indexes for dispatch, tracking and company queries. |
| [`storage.rules`](storage.rules) | Storage rules for generated label PDFs. |
| [`seed/`](seed/) | Emulator-first demo data (`seed.ts`), including orders, packages, dispatch orders, tracking events, inventory and demo accounts. |

## Commands

```bash
npm run emulators     # start Auth, Firestore, Functions and Storage emulators
npm run seed          # reset and seed emulator demo data
npm run seed:real     # write seed data to wms-phase1-prod (requires ADC)
```

## Data model

The collection layout, field definitions and query examples are documented in
[`docs/09-database-guide.md`](../docs/09-database-guide.md).

Key collections include `orders`, `pickLists`, `packages`, `dispatchOrders`,
`trackingEvents`, `inventory`, `inventoryLocations`, `reservations`,
`locations`, `skus`, `allowedUsers`, `companies`, `cargoHandovers`, `returns`,
`cycleCounts`, `stockAdjustments`, `inboundReceipts` and `auditLogs`.

All stock-changing operations run inside Firestore transactions. Callable
functions validate input with the shared Zod schemas in [`shared/`](../shared/)
and record audit entries for traceability.
