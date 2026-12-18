#ifndef SPENDWISE_STRUCTURES_H
#define SPENDWISE_STRUCTURES_H

#include <mutex>
#include <string>
#include <unordered_map>
#include <vector>

// ============================================================
// Global Constants
// ============================================================
const int NUM_CATEGORIES = 5;
const int INCOME = 1;
const int EXPENSE = 2;

const int MAX_TRANSACTIONS = 5000;                  // per user
const long long MAX_AMOUNT_PAISA = 100000000000LL;  // Rs. 1,000,000,000.00 in integer paisa
const double MAX_AMOUNT = 1000000000.0;             // largest amount accepted in rupees

const char CATEGORY_NAMES[NUM_CATEGORIES][20] = {
    "Food", "Transportation", "Education", "Shopping", "Entertainment"
};
const int DAYS_IN_MONTH[12] = {
    31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31
};

const char DEFAULT_BUDGET_MONTH[] = "DEFAULT";
const char SESSION_COOKIE_NAME[] = "spendwise_session";
const long long SESSION_TTL_STANDARD = 24LL * 60LL * 60LL;        // 24 hours
const long long SESSION_TTL_REMEMBER = 30LL * 24LL * 60LL * 60LL; // 30 days

// Login rate limiting
const int RATE_LIMIT_MAX_ATTEMPTS = 5;
const long long RATE_LIMIT_WINDOW_SECONDS = 15LL * 60LL;          // 15 minutes
const size_t RATE_LIMIT_MAX_ENTRIES = 10000;

// ============================================================
// Data Structures (strictly procedural structs — no classes)
// Money is stored internally as integer paisa (long long) to
// eliminate floating-point rounding drift.
// ============================================================

struct Transaction {
    int userId;
    int id;
    int type;                // INCOME (1) or EXPENSE (2)
    long long amount;        // integer paisa (> 0)
    int category;            // 0..4 index in CATEGORY_NAMES (-1 for income)
    std::string date;        // DD-MM-YYYY
    std::string description;
};

struct MonthTotal {
    std::string month;                   // YYYY-MM
    long long total;                     // all expenses of the month (paisa)
    long long totalIncome;               // all income of the month (paisa)
    long long byCategory[NUM_CATEGORIES];// expenses of each category (paisa)
};

struct BudgetRecord {
    int userId;
    int category;            // 0..4
    std::string month;       // "YYYY-MM" or "DEFAULT"
    long long limit;         // integer paisa >= 0 (0 means no limit)
};

struct User {
    int id;
    std::string name;
    std::string email;          // stored lowercase, unique
    std::string passwordHash;   // "argon2id$<salt_hex>$<hash_hex>"
    std::string dateFormat;     // "MMM DD, YYYY" | "DD-MM-YYYY" | "YYYY-MM-DD"
};

// Stores an active server-side session (only the BLAKE2b hash of the token is stored)
struct Session {
    std::string tokenHash;      // 64 hex chars (BLAKE2b-256 of raw token)
    int userId;
    long long expiresAt;        // Unix epoch seconds
};

struct RateLimitEntry {
    int failures;
    long long windowStart;      // Unix epoch seconds
};

struct BudgetAlert {
    int category;
    std::string level;          // "none" | "ok" | "warning" | "exceeded"
    long long spent;
    long long limit;
    long long remaining;
    double percentUsed;
    std::string message;
};

struct TransactionWarning {
    std::string level;          // "warning" | "exceeded" | "overspending"
    std::string message;
};

struct TransactionQuery {
    std::string search;
    std::string type;           // "all" | "income" | "expense"
    std::string category;       // "all" | "0".."4" | category name
    std::string month;          // "all" | "YYYY-MM"
    std::string sort;           // "newest" | "oldest" | "highest" | "lowest"
    int limit;                  // 0 = no limit
};

struct TransactionQueryResult {
    std::vector<Transaction> items;
    int totalUserCount;
    long long totalIncome;
    long long totalExpense;
    long long net;
};

struct FinancialSummary {
    int incomeCount;
    int expenseCount;
    long long totalIncome;
    long long totalExpense;
    long long balance;
    double savingsRate;
    long long categoryTotals[NUM_CATEGORIES];
    double categoryPercents[NUM_CATEGORIES];
    int topCategoryIndex;
    bool hasExpense;
    Transaction highestExpense;
    Transaction lowestExpense;
};

struct PredictionResult {
    bool available;
    std::string reason;
    std::string targetMonth;
    std::string latestDataMonth;
    std::string excludedMonth;
    bool excludeLatestApplied;
    std::vector<MonthTotal> history;
    std::vector<MonthTotal> monthsUsed;
    long long predictedTotal;
    long long predictedIncome;
    long long predictedByCategory[NUM_CATEGORIES];
    long long budgetLimits[NUM_CATEGORIES];
    long long budgetCeiling;
    long long currentBalance;
    bool exceedsBalance;
    bool lowConfidence;
};

// Shared in-memory server state (mutex protects vectors, sessions, and file writes)
struct AppState {
    std::vector<User> users;
    std::vector<Transaction> transactions;
    std::vector<BudgetRecord> budgets;
    std::vector<Session> sessions;
    std::mutex dataMutex;
    std::unordered_map<std::string, RateLimitEntry> loginAttempts;
    std::mutex rateLimitMutex;
    std::string dataDir;
};

#endif // SPENDWISE_STRUCTURES_H
