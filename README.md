# SpendWise — Multi-User Personal Expense Tracker (C++ Web Edition)

SpendWise transforms the original console-based C++ personal expense tracker (`original_reference/SpendWise_Final.cpp.txt`) into a multi-user web application while strictly preserving its **procedural C++ architecture**, **plain-text file storage**, **financial calculations**, **prediction algorithm**, and **approved Google Stitch HTML/CSS/JS interface**.

---

## Key Features

- **Multi-User Authentication:** Registration, login, logout, profile updates, password changes, and cascading account deletion using **Argon2id** password hashing (`third_party/monocypher.c`) and HTTP-only server-side sessions.
- **Strict Account Isolation:** Every record in memory and on disk is scoped to `userId`. The backend derives the user exclusively from the validated `spendwise_session` cookie—never from client-supplied IDs.
- **Transactions (PKR / `Rs.`):** Full CRUD across Income and 5 Expense categories (`Food`, `Transportation`, `Education`, `Shopping`, `Entertainment`) with search, filter (type/category/month), and sort (`newest`, `oldest`, `highest`, `lowest`).
- **Budget Management:** Per-category monthly ceilings (exact `YYYY-MM` with `DEFAULT` fallback), **80% warning threshold**, and **>100% (`TOLERANCE = 0.005`) exceeded alerts**.
- **Analytics & Predictions:** Recursive total/category calculations, net balance, savings rate, highest/lowest expense extremes, chronological monthly comparisons (`bubbleSortMonths`), and next-month forecasts (`all` vs `last3`, optional `excludeLatest`) with low-confidence detection.
- **Responsive Desktop & Mobile UI:** All approved Stitch desktop and mobile pages connected to the C++ HTTP JSON API with vanilla JavaScript `fetch`.
- **Plain-Text Storage:** Human-readable pipe-delimited files (`data/users.txt`, `data/transactions.txt`, `data/budgets.txt`) updated atomically via temp-file swap.

---

## Folder Structure

```text
SpendWise/
├── backend/              # Procedural C++17 HTTP API server (structs + free functions, 0 classes)
│   ├── main.cpp          # Server startup, static serving, /data & /backend blocking, Stitch 404 handler
│   ├── structures.h      # Constants and procedural structs (Transaction, MonthTotal, BudgetRecord, User, AppState)
│   ├── helpers.{h,cpp}   # Validation, rounding, date/leap-year, sanitization, CSPRNG, hex helpers
│   ├── storage.{h,cpp}   # Atomic plain-text load/save for users.txt, transactions.txt, budgets.txt
│   ├── auth.{h,cpp}      # Argon2id hashing, in-memory sessions, register/login/logout/profile/delete
│   ├── transactions.{h,cpp} # User-scoped CRUD, search/filter/sort, budget warnings
│   ├── calculations.{h,cpp} # Recursive totals, balance, summary, highest/lowest extremes
│   ├── budgets.{h,cpp}   # DEFAULT vs YYYY-MM limit resolution and 80%/100% status evaluation
│   ├── predictions.{h,cpp}  # Monthly aggregation, bubbleSortMonths, sumMonthsRecursive, forecast
│   └── api.{h,cpp}       # REST JSON route handlers under /api/*
├── frontend/             # Approved Google Stitch HTML/CSS/JS frontend (desktop & mobile)
│   ├── index.html        # Session-aware entry redirect
│   ├── code__*.html      # 24 approved Stitch pages (wired to API + error/state pages)
│   ├── predictions_mobile.html # Mobile forecast page matching the Stitch mobile design system
│   └── assets/
│       ├── images/       # Deduplicated image assets (image_1.png, image_2.png, image_3.png)
│       └── js/           # Vanilla JS modules (api.js, format.js, ui.js, auth.js) & pages/*.js
├── data/                 # Runtime plain-text storage (never exposed over HTTP — 403 blocked)
├── third_party/          # Vendored zero-dependency libraries (httplib.h, json.hpp, monocypher.h/.c)
├── original_reference/   # Untouched backups of SpendWise_Final.cpp.txt & original Stitch HTMLs
├── docs/                 # Detailed API, architecture, and testing documentation
│   ├── API_REFERENCE.md
│   ├── ARCHITECTURE.md
│   └── TESTING_REPORT.md
├── Makefile              # Cross-platform build (Linux & Windows MinGW-w64)
├── package.json          # Minimal zero-dependency launcher for preview environments
└── spendwise             # Compiled Linux server binary
```

---

## Technology Stack

- **Backend:** Procedural C++17 (no application classes, zero external system dependencies)
- **Third-Party C/C++ Libraries (vendored in `third_party/`):**
  - `cpp-httplib` v0.72.0 (`httplib.h`) — embedded HTTP server
  - `nlohmann/json` (`json.hpp`) — JSON serialization/parsing
  - `Monocypher` (`monocypher.c`, `monocypher.h`) — Argon2id password hashing
- **Frontend:** HTML, CSS (Stitch Tailwind config), vanilla JavaScript (`fetch`)
- **Storage:** Plain-text pipe-delimited files (`users.txt`, `transactions.txt`, `budgets.txt`)
- **Currency & Date Format:** Pakistani Rupees (`PKR` / `Rs.`), internal date format `DD-MM-YYYY`

---

## Build & Run

### Linux / macOS

```bash
make
./spendwise
```

By default the server listens on `http://localhost:3000`. Override the port with `PORT=8080 ./spendwise` or `./spendwise 8080`.

To rebuild cleanly:

```bash
make clean && make
```

### Windows (MinGW-w64)

```bash
mingw32-make windows
spendwise.exe
```

No OpenSSL or external package install is required—Windows CSPRNG uses `BCryptGenRandom` (`-lbcrypt`) and sockets use Winsock (`-lws2_32`), both linked by the `windows` Makefile target.

### Notes on Sessions & Offline Mode

- **In-memory sessions:** Restarting the server clears active sessions (users simply log in again). All user accounts, transactions, and budgets persist in `data/*.txt`.
- **Forgot Password:** Because this academic project runs offline without an SMTP server, `POST /api/auth/forgot-password` honestly returns HTTP `501` instead of pretending to send an email.
- **Currency:** Locked strictly to `PKR (Rs.)` with no fabricated exchange rates.

---

## Documentation

- [API Reference](docs/API_REFERENCE.md) — All HTTP endpoints, payloads, and status codes
- [Architecture & Storage](docs/ARCHITECTURE.md) — Module breakdown, preserved C++ logic, and text-file formats
- [Testing Report](docs/TESTING_REPORT.md) — Automated API, security, persistence, and link verification results
