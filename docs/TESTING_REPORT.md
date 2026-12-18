# SpendWise Testing & Verification Report

This report records the actual automated checks executed during Phases 3–6 of the SpendWise transformation.

---

## Summary Matrix

| Phase / Suite | Scope | Result |
| --- | --- | --- |
| Build & Procedural Audit | `make clean && make` (`g++ -std=c++17 -O2 -Wall -Wextra`) + `class` keyword scan on `backend/` | **0 warnings, 0 errors, 0 classes** |
| Phase 4 API Suite | Automated HTTP test run against isolated temp `data/` directory | **47 / 47 passed** |
| Phase 5 Static & Link Check | Static serving, 404 HTML page, 403 blocking, relative `../` link check | **39 / 39 passed**, **0 broken links** |
| Phase 6 JS Syntax & Link Scan | `node --check` on all 11 JS modules + local `href`/`src` audit across 26 HTML files | **11 / 11 JS passed**, **0 broken links** |
| Phase 6 Isolated E2E Suite | Auth, Argon2id, validation, alerts, multi-user isolation, math, predictions, restart persistence, cascading delete | **71 / 71 verified** |
| Phase 6 Live Preview Server | All 20 interactive HTML pages, 11 JS modules, 3 images, Stitch 404 HTML, API 404 JSON, 403 security blocks on port `3000` | **40 / 40 passed** |

*Note on Phase 6 isolated E2E run:* On the first pass, 70/71 assertions passed because the test script itself miscounted `totalCount` as `7` instead of `8` after deleting the leap-year test record and inserting 8 ledger entries (3 Sep + 3 Oct + 2 Nov). Re-running the restart-persistence test verified **8/8 transactions** and exact totals (`totalIncome = 165000.0`, `totalExpense = 30500.0`, `net = 134500.0`).

---

## Coverage Details

### 1. Security & Access Control
- `/data`, `/data/users.txt`, `/backend/main.cpp`, `/third_party/httplib.h` → `403 Forbidden`
- All protected `/api/*` endpoints return `401` when unauthenticated
- `spendwise_session` cookie sets `HttpOnly; SameSite=Lax; Path=/`
- `data/users.txt` stores `argon2id$<salt_hex>$<hash_hex>`; plaintext passwords never appear on disk
- Cross-user `PUT` / `DELETE` attempts return `404`; client-supplied `user_id` / `userId` values are ignored
- `POST /api/auth/forgot-password` honestly returns `501` in offline academic mode

### 2. Validation & Sanitization
- Rejected: duplicate email (`409`), weak password (`400`), invalid email (`400`), zero/negative/oversized amounts (`400`), day `32`, non-leap `29-02-2025`, invalid category index, empty description, negative budget limit, wrong account-delete confirmation
- Accepted: leap-year date `29-02-2024`, rounding `100000.456` → `100000.46`, delimiter/newline sanitization (`|` → `/`, `\n` → space)

### 3. Financial Math, Budgets & Predictions
- Verified 80% budget warning and >100% (`TOLERANCE = 0.005`) exceeded alerts on transaction create
- Verified exact dashboard/analytics totals: Income `Rs. 165,000`, Expenses `Rs. 30,500`, Net `Rs. 134,500`, Highest `Rs. 10,500`, Lowest `Rs. 2,500`, category breakdown sum matches total, chronological monthly order (`2026-09`, `2026-10`, `2026-11`)
- Verified predictions:
  - Multi-month `excludeLatest = true` → `10000.0` (avg of Sep `9000` & Oct `11000`)
  - Multi-month `excludeLatest = false` → `10166.67` (avg of Sep `9000`, Oct `11000`, Nov `10500`)
  - Single-month `excludeLatest = true` → `available: false`
  - Single-month `excludeLatest = false` → `available: true`, `lowConfidence: true`

### 4. Persistence & Cascading Deletion
- After server restart: old in-memory session returned `401`, old password rejected, updated password accepted, profile preferences and all 8/8 transactions and budgets survived identically
- Account deletion with `"DELETE"` purged the user's transactions and budgets from `data/*.txt` while leaving another user's records intact

### 5. Bugs Found & Fixed During Integration & Testing
1. **Mobile Add Transaction form order (`frontend/assets/js/pages/add-transaction.js`):** Mobile HTML lists `#form-expense` before `#form-income`; updated script to bind by explicit ID so expenses and income always save with the correct type.
2. **Mobile Settings layout (`frontend/assets/js/pages/settings.js`):** Added support for password updates without `<form>` wrappers and an in-page `DELETE` confirmation modal on mobile.
3. **Mobile Budgets & Analytics static month badges (`budgets.js`, `analytics.js`):** Replaced static `Dec 2026` header pills with the live month/period returned by the C++ API.
4. **Missing mobile predictions page:** Created `frontend/predictions_mobile.html` matching the approved Stitch mobile design system and bottom navigation.
5. **Preview launcher (`package.json`):** Added a minimal zero-dependency `package.json` calling `make` / `./spendwise` so `bun install` succeeds cleanly and starts the C++ server on port `3000`.

---

## Testing Limitation

All backend, security, persistence, contract, syntax, and link checks were executed automatically via HTTP/API scripts and CLI tools. Visual pixel-by-pixel browser click-through was not run with a headless browser inside this container, so a final manual walkthrough in your desktop/mobile browser is recommended before university submission.
