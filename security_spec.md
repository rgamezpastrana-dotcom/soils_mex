# Security Specification: Visit Counter (`/site_metrics/visits`)

## 1. Data Invariants
1. **Default-Deny Baseline**: Every path outside `/site_metrics/visits` is strictly denied for both read and write.
2. **Singleton Metric Document**: Only the fixed document ID `visits` inside `/site_metrics` may be read, initialized, or incremented. Collection listing (`list`) and deletion (`delete`) are permanently denied.
3. **Zero PII**: The document contains exclusively two fields: `count` (integer) and `updatedAt` (Firestore server timestamp). No user identifiers, IP addresses, emails, or arbitrary strings are permitted.
4. **Strict Schema Enforcement**: `isValidVisitCounter(data)` validates exact required and allowed keys (`count`, `updatedAt`), strict types (`int`, `timestamp`), and bounded integer range (`1 <= count <= 1000000000`).
5. **Monotonic Increment Only**:
   - On `create`: `count` MUST equal `1` and `updatedAt` MUST equal `request.time`.
   - On `update`: `affectedKeys()` MUST contain only `['count', 'updatedAt']`, `incoming().count` MUST equal `existing().count + 1`, and `incoming().updatedAt` MUST equal `request.time`.
6. **Path ID Hardening**: `metricId` is validated via `isValidId(metricId)` and pinned to `'visits'`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return `PERMISSION_DENIED`)
1. **Shadow Field Injection on Create**: `{ "count": 1, "updatedAt": "<serverTime>", "isAdmin": true }` -> Blocked by `hasOnly(['count', 'updatedAt'])`.
2. **Shadow Field Injection on Update**: `{ "count": 2, "updatedAt": "<serverTime>", "note": "spam" }` -> Blocked by `isValidVisitCounter()` and `affectedKeys().hasOnly(...)`.
3. **Arbitrary Jump on Create**: `{ "count": 999999, "updatedAt": "<serverTime>" }` -> Blocked by `incoming().count == 1`.
4. **Arbitrary Jump on Update**: `{ "count": 500, "updatedAt": "<serverTime>" }` when existing count is `10` -> Blocked by `incoming().count == existing().count + 1`.
5. **Counter Reset / Decrement**: `{ "count": 0, "updatedAt": "<serverTime>" }` or `existing().count - 1` -> Blocked by `incoming().count == existing().count + 1`.
6. **Type Poisoning (Float / String)**: `{ "count": "12", "updatedAt": "<serverTime>" }` or `{ "count": 1.5, "updatedAt": "<serverTime>" }` -> Blocked by `data.count is int`.
7. **Client Timestamp Spoofing**: `{ "count": 2, "updatedAt": "2020-01-01T00:00:00Z" }` -> Blocked by `incoming().updatedAt == request.time`.
8. **Arbitrary Document Creation (ID Poisoning)**: `create /site_metrics/fake_doc_123` or 1.5KB junk ID -> Blocked by `isValidId(metricId) && metricId == 'visits'`.
9. **Collection Scraping (`list`)**: `list /site_metrics` -> Blocked by `allow list: if false;`.
10. **Document Deletion**: `delete /site_metrics/visits` -> Blocked by `allow delete: if false;`.
11. **Unprotected Collection Write**: `create /users/attacker` or `create /admin/root` -> Blocked by default-deny `match /{document=**}`.
12. **Missing Required Field on Create**: `{ "count": 1 }` (omitting `updatedAt`) -> Blocked by `data.keys().hasAll(['count', 'updatedAt'])`.
