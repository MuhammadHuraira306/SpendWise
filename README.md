# SpendWise — Personal Expense Tracker

SpendWise is a procedural C++17 HTTP server (`cpp-httplib`, `nlohmann/json`, `monocypher`) with a static HTML/CSS/JS frontend and pipe-delimited flat-file storage in `data/`.

> **Note:** This is a **local academic project** intended to run on localhost over **plain HTTP** (no TLS). Do not expose it directly to the public internet without placing it behind HTTPS and hardening deployment settings.

## Prerequisites

- `g++` (C++17 support) and `gcc`
- `make` (or `mingw32-make` on Windows with MinGW)

## Build & Run

```bash
make
./spendwise [port]
```

By default, the server binds to **`127.0.0.1`** on port **`3000`**.

### Environment Variables

- `PORT` — Overrides the listening port (default: `3000`). A positional CLI argument (`./spendwise 8080`) takes precedence over `PORT`.
- `HOST` — Interface to bind to (default: `127.0.0.1`). Setting `HOST=0.0.0.0` exposes the plain-HTTP server on all network interfaces and prints a startup warning.
- `DATA_DIR` — Path to the data folder (default: `data`).

### Sanitizer Build (Optional)

```bash
make sanitize
./spendwise_san [port]
```

## Data Folder (`data/`)

All records are stored as pipe-delimited text files using atomic temp-file writes:

- `data/users.txt` — Accounts (`user_id|name|email|argon2id_hash|date_format`)
- `data/transactions.txt` — Income and expenses (`user_id|id|type|amount|category|DD-MM-YYYY|description`)
- `data/budgets.txt` — Monthly or `DEFAULT` category budget limits (`user_id|category|month|limit`)
- `data/sessions.txt` — Persisted active sessions storing only BLAKE2b-256 token hashes (`token_hash|user_id|expires_at`)

Direct HTTP access to `/data`, `/backend`, and `/third_party` is blocked with `403 Forbidden`.

## Demo Account

Sample data is included in `data/` under the demo account:

- **Email:** `demo@spendwise.pk`
- **Password:** *(Not stored in plaintext in the repository; only its Argon2id hash is in `data/users.txt`. Register a new account via the Create Account page to test freely.)*

## Authentication & Security Notes

- Passwords are hashed with Argon2id (Monocypher) with a random 16-byte salt.
- Login is rate limited per email and per client IP (5 failed attempts within 15 minutes returns `429` with `Retry-After`).
- Browser sessions use `HttpOnly` cookies (tokens are not stored in `localStorage` or `sessionStorage`).
- Non-GET authenticated API calls enforce `X-Requested-With: SpendWise`, and cookie-authenticated mutations verify same-host `Origin`/`Referer`.
