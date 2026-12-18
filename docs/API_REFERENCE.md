# SpendWise HTTP API Reference

All endpoints accept and return `application/json; charset=utf-8` and are served by the procedural C++ backend (`backend/api.cpp`).

- **Authentication:** Server-side cookie `spendwise_session` (`HttpOnly; SameSite=Lax; Path=/`).
  - Standard TTL: `24 hours` (`SESSION_TTL_STANDARD`)
  - Remember Me TTL: `30 days` (`SESSION_TTL_REMEMBER`)
- **Authorization:** Protected endpoints return `401` when unauthenticated and never trust client-supplied `user_id` / `userId`.
- **Static Security:** Paths starting with `/data`, `/backend`, `/third_party`, or containing `..` return `403`. Unknown `/api/*` paths return JSON `404`; unknown non-API paths serve `frontend/code__404_not_found.html` with `404`.
- **Payload Limit:** `1 MB` max per request body.

---

## Health

### `GET /api/health`
Public health check.

- **200:** `{"service":"SpendWise C++ Backend","status":"ok"}`

---

## Authentication

### `POST /api/auth/register`
Creates a new account, hashes password with Argon2id, creates a session cookie, and writes `data/users.txt`.

- **Body:** `{ "name": string, "email": string, "password": string }` (password >= 8 chars, valid unique email)
- **201:** `{ "user": User }` + `Set-Cookie: spendwise_session=...`
- **400:** Validation error (invalid email, empty name, weak password)
- **409:** Email already registered

### `POST /api/auth/login`
Verifies email/password against Argon2id hash and sets session cookie.

- **Body:** `{ "email": string, "password": string, "rememberMe"?: boolean }`
- **200:** `{ "user": User }` + `Set-Cookie`
- **401:** Invalid credentials

### `POST /api/auth/logout`
Invalidates the active in-memory session and clears the session cookie.

- **200:** `{ "ok": true }`

### `POST /api/auth/forgot-password`
Honest offline stub (no SMTP mail server configured in academic build).

- **501:** `{ "error": "..." }`

### `GET /api/auth/me` *(Protected)*
Returns the authenticated user.

- **200:** `{ "user": User }`

---

## Profile *(Protected)*

`User` shape: `{ "id", "name", "email", "dateFormat", "currency": "PKR" }`

### `GET /api/profile`
Returns the current user's profile.

### `PUT /api/profile`
Updates `name`, `email`, and `dateFormat` (`"MMM DD, YYYY"`, `"DD-MM-YYYY"`, or `"YYYY-MM-DD"`). Currency remains locked to `"PKR"`.

- **Body:** `{ "name": string, "email": string, "dateFormat": string }`
- **200:** `{ "user": User }`
- **400 / 409:** Validation error or email conflict

### `PUT /api/profile/password`
Changes password after verifying `currentPassword`.

- **Body:** `{ "currentPassword": string, "newPassword": string }`
- **200:** `{ "ok": true }`
- **400 / 401:** Validation error or wrong current password

### `DELETE /api/profile`
Cascades deletion across the user's sessions, transactions, budgets, and account record.

- **Body:** `{ "confirmation": "DELETE" }`
- **200:** `{ "ok": true }` + clears cookie
- **400:** Missing or incorrect confirmation string

---

## Transactions *(Protected)*

`Transaction` shape:
```json
{
  "id": 1,
  "type": "expense",
  "typeLabel": "Expense",
  "amount": 6000.0,
  "categoryIndex": 0,
  "category": "Food",
  "date": "05-09-2026",
  "description": "Groceries Sep"
}
```
For income transactions, `categoryIndex` is `-1` and `category` is `"N/A"`.

### `GET /api/transactions`
Lists, searches, filters, and sorts only the authenticated user's transactions.

- **Query params (optional):**
  - `search`: case-insensitive match on description, category, or ID
  - `type`: `all | income | expense`
  - `category`: `all | 0..4 | Food | Transportation | Education | Shopping | Entertainment`
  - `month`: `all | YYYY-MM`
  - `sort`: `newest | oldest | highest | lowest`
- **200:** `{ "transactions", "totalCount", "shownCount", "totalIncome", "totalExpense", "net", "availableMonths" }`

### `POST /api/transactions`
Adds a transaction (max `5000` per user, amount `> 0` and `<= 1,000,000,000`, rounded to cents, strict `DD-MM-YYYY` date including leap-year validation, `|` replaced with `/` and newlines replaced with spaces).

- **Body:** `{ "type": "income"|"expense", "amount": number, "category"?: 0..4|name, "date": "DD-MM-YYYY", "description": string }`
- **201:** `{ "transaction": Transaction, "warnings": [{ "level": "warning"|"exceeded"|"overspending", "message": string }] }`
- **400:** Validation error

### `PUT /api/transactions/:id`
Updates an existing transaction owned by the authenticated user.

- **200:** `{ "transaction": Transaction, "warnings": [...] }`
- **404:** Transaction not found or owned by another user

### `DELETE /api/transactions/:id`
Deletes a transaction owned by the authenticated user.

- **200:** `{ "ok": true }`
- **404:** Transaction not found or owned by another user

---

## Budgets *(Protected)*

### `GET /api/budgets`
- **Query param:** `month` (`YYYY-MM`, optional; defaults to latest active month)
- **200:**
```json
{
  "month": "2026-11",
  "totalLimit": 15000.0,
  "totalSpent": 10500.0,
  "remaining": 4500.0,
  "utilizationPercent": 70.0,
  "alertCount": 1,
  "categories": [
    {
      "index": 0,
      "name": "Food",
      "limit": 10000.0,
      "spent": 10500.0,
      "remaining": -500.0,
      "percentUsed": 105.0,
      "status": "exceeded",
      "message": "..."
    }
  ]
}
```
Category `status` values: `"none"` (no limit), `"ok"` (<80%), `"warning"` (>=80% and within `limit + 0.005`), `"exceeded"` (`> limit + 0.005`).

### `PUT /api/budgets`
Updates one or more category limits (`0` clears a limit, negative values rejected).

- **Body:** `{ "month": "YYYY-MM"|"DEFAULT", "limits": { "Food": 10000, ... } }`
- **200:** Same payload as `GET /api/budgets`

---

## Dashboard & Analytics *(Protected)*

### `GET /api/dashboard`
- **Query params:** `month` (optional `YYYY-MM`), `range` (`3m | 6m | 12m`)
- **200:** `{ "activeMonth", "totalTransactionCount", "totalBalance", "monthIncome", "monthExpense", "monthNet", "prevIncome", "prevExpense", "savingsRate", "monthlySeries", "categoryMix", "budgetSummary", "recentTransactions" }`

### `GET /api/analytics/summary`
- **Query param:** `period` (`latest | last3 | all | YYYY-MM`)
- **200:** `{ "period", "totalIncome", "totalExpense", "balance", "savingsRate", "incomeCount", "expenseCount", "highestExpense", "lowestExpense" }`

### `GET /api/analytics/categories`
- **Query param:** `period` (`latest | last3 | all | YYYY-MM`)
- **200:** `{ "period", "totalExpense", "topCategory", "categories": [{ "index", "name", "amount", "percent" }] }`

### `GET /api/analytics/monthly`
- **Query param:** `range` (`3m | 6m | 12m`)
- **200:** `{ "months": [{ "month", "totalExpenses", "totalIncome", "byCategory": [5] }] }`

---

## Spending Predictions *(Protected)*

### `GET /api/predictions`
Runs the preserved historical average algorithm (`buildMonthlyTotals` → `bubbleSortMonths` → `sumMonthsRecursive`).

- **Query params:**
  - `mode`: `last3 | all` (default `last3`)
  - `excludeLatest`: `true | false` (default `true`)
- **200:** `{ "available", "reason", "mode", "excludeLatest", "targetMonth", "excludedMonth", "totalHistoryMonths", "history", "monthsUsed", "predictedTotal", "predictedIncome", "expectedRemainingBalance", "predictedByCategory": [...], "budgetCeiling", "currentBalance", "exceedsBalance", "lowConfidence" }`
