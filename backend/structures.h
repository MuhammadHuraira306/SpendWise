#ifndef SPENDWISE_STRUCTURES_H
#define SPENDWISE_STRUCTURES_H

#include <mutex>
#include <string>
#include <vector>

// ============================================================
// Global Constants (preserved from SpendWise_Final.cpp)
// ============================================================
const int NUM_CATEGORIES = 5;
const int INCOME = 1;
const int EXPENSE = 2;

const int MAX_TRANSACTIONS = 5000;      // per user (keeps recursive functions safe)
const double MAX_AMOUNT = 1000000000.0; // largest amount accepted
const double TOLERANCE = 0.005;         // half a paisa, used when comparing money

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

// ============================================================
// Data Structures (strictly procedural structs — no classes)
// ============================================================

// Stores one income or expense record (extended with userId for multi-user support)
struct Transaction {
    int userId;
    int id;
    int type;                // INCOME (1) or EXPENSE (2)
    double amount;           // kept to 2 decimal places
    int category;            // 0..4 index in CATEGORY_NAMES (-1 for income)
    std::string date;        // DD-MM-YYYY
    std::string description;
};

// Stores totals of one month (original fields preserved + totalIncome added for forecast UI)
struct MonthTotal {
    std::string month;                   // YYYY-MM
    double total;                        // all expenses of the month
    double totalIncome;                  // all income of the month
    double byCategory[NUM_CATEGORIES];   // expenses of each category
};

// Stores a monthly (or DEFAULT standing) budget limit per user and category
struct BudgetRecord {
    int userId;
    int category;            // 0..4
    std::string month;       // "YYYY-MM" or "DEFAULT"
    double limit;            // >= 0 (0 means no limit)
};

// Stores one registered SpendWise account
struct User {
    int id;
    std::string name;
    std::string email;          // stored lowercase, unique
    std::string passwordHash;   // "argon2id$<salt_hex>$<hash_hex>"
    std::string dateFormat;     // "MMM DD, YYYY" | "DD-MM-YYYY" | "YYYY-MM-DD"
};

// Stores an active server-side session in memory
struct Session {
    std::string token;          // 64 hex chars (256-bit random)
    int userId;
    long long expiresAt;        // Unix epoch seconds
};

// Stores warning/status info returned to the API after budget checks
struct BudgetAlert {
    int category;
    std::string level;          // "none" | "ok" | "warning" | "exceeded"
    double spent;
    double limit;
    double remaining;
    double percentUsed;
    std::string message;
};

// Simple warning entry attached to transaction create/update responses
struct TransactionWarning {
    std::string level;          // "warning" | "exceeded" | "overspending"
    std::string message;
};

// Result of filtering/searching transactions for a user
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
    double totalIncome;
    double totalExpense;
    double net;
};

// Financial summary result (preserved from showSummary / showHighestLowest)
struct FinancialSummary {
    int incomeCount;
    int expenseCount;
    double totalIncome;
    double totalExpense;
    double balance;
    double savingsRate;
    double categoryTotals[NUM_CATEGORIES];
    double categoryPercents[NUM_CATEGORIES];
    int topCategoryIndex;
    bool hasExpense;
    Transaction highestExpense;
    Transaction lowestExpense;
};

// Forecast result (preserved from showPrediction)
struct PredictionResult {
    bool available;
    std::string reason;
    std::string targetMonth;
    std::string excludedMonth;
    std::vector<MonthTotal> history;
    std::vector<MonthTotal> monthsUsed;
    double predictedTotal;
    double predictedIncome;
    double predictedByCategory[NUM_CATEGORIES];
    double budgetLimits[NUM_CATEGORIES];
    double budgetCeiling;
    double currentBalance;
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
    std::string dataDir;
};

#endif // SPENDWISE_STRUCTURES_H
