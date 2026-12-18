# SpendWise Architecture & Code Preservation

SpendWise is designed as a maintainable, university-level procedural C++ application. Every custom backend file uses **only structs, constants, arrays, `std::vector`, and free functions**—zero custom C++ classes.

---

## 1. Module Responsibilities (`backend/`)

| Module | Purpose | Key Functions |
| --- | --- | --- |
| `structures.h` | Shared constants and procedural structs | `NUM_CATEGORIES`, `INCOME`, `EXPENSE`, `MAX_TRANSACTIONS`, `MAX_AMOUNT`, `TOLERANCE`, `Transaction`, `MonthTotal`, `BudgetRecord`, `User`, `Session`, `BudgetAlert`, `TransactionQuery`, `FinancialSummary`, `PredictionResult`, `AppState` |
| `helpers.{h,cpp}` | Input validation, rounding, date math, CSPRNG | `roundToCents`, `isLeapYear`, `isValidDate`, `isValidMonthKey`, `getMonthKey`, `getNextMonthKey`, `sanitizeField`, `splitLine`, `parseStrictInt`, `parseStrictDouble`, `fillRandomBytes`, `constantTimeEquals` |
| `storage.{h,cpp}` | Atomic plain-text persistence | `ensureDataDirectory`, `atomicWriteFile`, `loadAllData`, `loadUsers`/`saveUsers`, `loadTransactions`/`saveTransactions`, `loadBudgets`/`saveBudgets` |
| `auth.{h,cpp}` | Argon2id password hashing & session management | Password hashing (`argon2id$<salt_hex>$<hash_hex>`), session creation/validation/expiry (`SESSION_TTL_STANDARD` / `SESSION_TTL_REMEMBER`), register, login, profile update, password change, cascading account delete |
| `transactions.{h,cpp}` | User-scoped transaction CRUD & querying | `getUserTransactions`, `getUserTransactionsForMonth`, `generateNextId`, `findIndexById`, `findUserTransactionIndexById`, `addTransactionForUser`, `updateTransactionForUser`, `deleteTransactionForUser`, `queryTransactionsForUser` |
| `calculations.{h,cpp}` | Preserved financial calculations | Recursive total & category total calculations, net balance, summary, highest/lowest expense extremes |
| `budgets.{h,cpp}` | Monthly limit resolution & alert thresholds | Resolves exact `YYYY-MM` limit first, then falls back to `DEFAULT`; checks 80% warning and `> limit + TOLERANCE` exceeded status |
| `predictions.{h,cpp}` | Preserved forecasting pipeline | `buildMonthlyTotals`, `bubbleSortMonths`, `sumMonthsRecursive`, `computePrediction` (`all` vs `last3`, optional `excludeLatest`, `lowConfidence` when only 1 usable month) |
| `api.{h,cpp}` | HTTP JSON routing & cookie auth | Maps all `/api/*` endpoints, extracts `spendwise_session`, validates JSON bodies, formats consistent JSON responses |
| `main.cpp` | Entry point & security middleware | Loads `data/`, sets `1 MB` payload limit, blocks `/data`, `/backend`, `/third_party`, `..` with `403`, serves `./frontend`, returns Stitch `404` HTML on unknown non-API routes |

---

## 2. Preservation from `original_reference/SpendWise_Final.cpp.txt`

| Original Concept | Preserved Behavior in Web Edition |
| --- | --- |
| Constants | `NUM_CATEGORIES = 5`, `INCOME = 1`, `EXPENSE = 2`, `MAX_TRANSACTIONS = 5000` (per user), `MAX_AMOUNT = 1000000000.0`, `TOLERANCE = 0.005` |
| Categories | `Food`, `Transportation`, `Education`, `Shopping`, `Entertainment` |
| Date format | Internal & storage format preserved as `DD-MM-YYYY` with `isLeapYear()` & `DAYS_IN_MONTH` validation |
| Money precision | `roundToCents()` applied on inputs and aggregates; displayed consistently as `Rs.` |
| Budget alerts | Warning at `>= 80%`, exceeded when `spent > limit + TOLERANCE` |
| Prediction algorithm | `buildMonthlyTotals` → `bubbleSortMonths` → `sumMonthsRecursive` (extended with `totalIncome` for display) |
| Field sanitization | `|` replaced with `/` and `\r`/`\n` replaced with spaces so delimiters cannot corrupt storage |
| Console I/O replacement | `cin`/`cout` replaced with JSON request validation and JSON API responses via `cpp-httplib` |

---

## 3. Plain-Text Storage Formats (`data/`)

All files are written using `atomicWriteFile()` (writes to `.tmp` file first, then atomically renames over the target using `std::rename` on Linux or `MoveFileExA` on Windows) to prevent partial/corrupted files on crash.

- **`data/users.txt`**
  ```text
  user_id|name|email|password_hash|date_format
  ```
- **`data/transactions.txt`**
  ```text
  user_id|transaction_id|type|amount|category|date|description
  ```
- **`data/budgets.txt`**
  ```text
  user_id|category|month|budget_limit
  ```
  (`month` is either `YYYY-MM` or `DEFAULT`.)

---

## 4. Security Architecture

- **Password Hashing:** Vendored **Monocypher Argon2id** (`CRYPTO_ARGON2_ID`, `nb_blocks = 16384`, `nb_passes = 3`, `nb_lanes = 1`, 16-byte random salt, 32-byte digest). Plaintext passwords are never stored or logged.
- **Session Tokens:** 256-bit cryptographically random tokens (64 hex chars) generated via `/dev/urandom` on Linux or `BCryptGenRandom` on Windows, compared in constant time (`constantTimeEquals`), stored in memory, and sent via `HttpOnly; SameSite=Lax; Path=/` cookies.
- **Concurrency:** Shared `AppState` data mutations are protected by `std::mutex`.
- **Static File Isolation:** Only `frontend/` is mounted for HTTP static serving; `/data`, `/backend`, `/third_party`, and path traversal (`..`) are explicitly rejected with `403`.
- **Frontend Safety:** User-supplied text is escaped via `escapeHtml()` before DOM insertion, and monetary figures always come from the C++ API.

---

## 5. Frontend Integration (`frontend/`)

- All approved Stitch HTML pages remain intact in `frontend/` with their original typography, palette, layouts, and SVG charts.
- Shared vanilla JS modules:
  - `assets/js/api.js` (`window.SW_API`) — `fetch` wrapper with `credentials: 'same-origin'`, 401 login redirect, and network error handling
  - `assets/js/format.js` (`window.SW_FMT`) — `escapeHtml`, `formatRs`, date conversions, category metadata
  - `assets/js/ui.js` (`window.SW_UI`) — toast notifications, user header/sidebar hydration, logout wiring, Lucide icon refresh
  - `assets/js/auth.js` (`window.SW_AUTH`) — session guard, login, signup, honest offline forgot-password handler
- Page scripts in `assets/js/pages/` connect Dashboard, Transactions, Add Income/Expense (desktop & mobile), Budgets, Analytics, Predictions (desktop & mobile), and Settings (desktop & mobile) to the C++ API.
