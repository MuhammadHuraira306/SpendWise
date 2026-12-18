#include "transactions.h"
#include "budgets.h"
#include "calculations.h"
#include "helpers.h"
#include "storage.h"

#include <algorithm>
#include <cmath>

std::vector<Transaction> getUserTransactions(const AppState& state, int userId) {
    std::vector<Transaction> result;
    for (size_t i = 0; i < state.transactions.size(); i++) {
        if (state.transactions[i].userId == userId) {
            result.push_back(state.transactions[i]);
        }
    }
    return result;
}

std::vector<Transaction> getUserTransactionsForMonth(
    const AppState& state,
    int userId,
    const std::string& monthKey
) {
    std::vector<Transaction> result;
    for (size_t i = 0; i < state.transactions.size(); i++) {
        const Transaction& t = state.transactions[i];
        if (t.userId == userId && getMonthKey(t.date) == monthKey) {
            result.push_back(t);
        }
    }
    return result;
}

// Returns the next unused ID (preserved from SpendWise_Final.cpp)
int generateNextId(const std::vector<Transaction>& list) {
    int maxId = 0;
    for (size_t i = 0; i < list.size(); i++) {
        if (list[i].id > maxId) maxId = list[i].id;
    }
    return maxId + 1;
}

// Returns index in list with matching ID, or -1 (preserved from SpendWise_Final.cpp)
int findIndexById(const std::vector<Transaction>& list, int id) {
    for (size_t i = 0; i < list.size(); i++) {
        if (list[i].id == id) return static_cast<int>(i);
    }
    return -1;
}

// Strictly enforces ownership: only returns index if BOTH userId AND id match
int findUserTransactionIndexById(const AppState& state, int userId, int id) {
    for (size_t i = 0; i < state.transactions.size(); i++) {
        if (state.transactions[i].id == id && state.transactions[i].userId == userId) {
            return static_cast<int>(i);
        }
    }
    return -1;
}

// Validates and attaches original balance + 80%/100% budget warnings for an expense
static void collectExpenseWarnings(
    const AppState& state,
    int userId,
    const Transaction& txn,
    std::vector<TransactionWarning>& outWarnings
) {
    std::vector<Transaction> userTxns = getUserTransactions(state, userId);
    double income = calculateTotalRecursive(userTxns, INCOME, 0);
    double expense = calculateTotalRecursive(userTxns, EXPENSE, 0);
    if (expense > income + TOLERANCE) {
        TransactionWarning w;
        w.level = "overspending";
        w.message = "Warning: your total expenses exceed your total income!";
        outWarnings.push_back(w);
    }

    std::string monthKey = getMonthKey(txn.date);
    double limits[NUM_CATEGORIES];
    getEffectiveBudgetLimits(state, userId, monthKey, limits);

    std::vector<Transaction> monthTxns = getUserTransactionsForMonth(state, userId, monthKey);
    BudgetAlert alert = evaluateBudgetAlert(monthTxns, limits, txn.category);
    if (alert.level == "exceeded" || alert.level == "warning") {
        TransactionWarning w;
        w.level = alert.level;
        w.message = alert.message;
        outWarnings.push_back(w);
    }
}

bool addTransactionForUser(
    AppState& state,
    int userId,
    int type,
    double rawAmount,
    int category,
    const std::string& date,
    const std::string& description,
    Transaction& outTxn,
    std::vector<TransactionWarning>& outWarnings,
    std::string& outError,
    int& outHttpStatus
) {
    outWarnings.clear();

    std::vector<Transaction> userTxns = getUserTransactions(state, userId);
    if (static_cast<int>(userTxns.size()) >= MAX_TRANSACTIONS) {
        outError = "Storage full! Maximum of 5,000 transactions per account reached.";
        outHttpStatus = 400;
        return false;
    }

    if (type != INCOME && type != EXPENSE) {
        outError = "Transaction type must be income or expense.";
        outHttpStatus = 400;
        return false;
    }

    if (!std::isfinite(rawAmount)) {
        outError = "Invalid amount.";
        outHttpStatus = 400;
        return false;
    }
    double amount = roundToCents(rawAmount);
    if (!(amount > 0.0 && amount <= MAX_AMOUNT)) {
        outError = "Invalid amount. Enter a number greater than 0 (up to 1,000,000,000).";
        outHttpStatus = 400;
        return false;
    }

    if (type == EXPENSE && (category < 0 || category >= NUM_CATEGORIES)) {
        outError = "Please select a valid expense category.";
        outHttpStatus = 400;
        return false;
    }

    std::string cleanDate = trim(date);
    if (!isValidDate(cleanDate)) {
        outError = "Invalid date. Use DD-MM-YYYY (e.g. 05-03-2025).";
        outHttpStatus = 400;
        return false;
    }

    std::string cleanDesc = sanitizeField(description);
    if (cleanDesc.empty() || cleanDesc.length() > 200) {
        outError = "Description cannot be empty (max 200 characters).";
        outHttpStatus = 400;
        return false;
    }

    Transaction t;
    t.userId = userId;
    t.id = generateNextId(state.transactions);
    t.type = type;
    t.amount = amount;
    t.category = (type == INCOME) ? -1 : category;
    t.date = cleanDate;
    t.description = cleanDesc;

    state.transactions.push_back(t);
    if (!saveTransactions(state)) {
        state.transactions.pop_back();
        outError = "Failed to save transaction to disk.";
        outHttpStatus = 500;
        return false;
    }

    if (t.type == EXPENSE) {
        collectExpenseWarnings(state, userId, t, outWarnings);
    }

    outTxn = t;
    outHttpStatus = 201;
    return true;
}

bool updateTransactionForUser(
    AppState& state,
    int userId,
    int txnId,
    double rawAmount,
    int category,
    const std::string& date,
    const std::string& description,
    Transaction& outTxn,
    std::vector<TransactionWarning>& outWarnings,
    std::string& outError,
    int& outHttpStatus
) {
    outWarnings.clear();

    int idx = findUserTransactionIndexById(state, userId, txnId);
    if (idx < 0) {
        outError = "Transaction not found.";
        outHttpStatus = 404;
        return false;
    }

    if (!std::isfinite(rawAmount)) {
        outError = "Invalid amount.";
        outHttpStatus = 400;
        return false;
    }
    double amount = roundToCents(rawAmount);
    if (!(amount > 0.0 && amount <= MAX_AMOUNT)) {
        outError = "Invalid amount. Enter a number greater than 0 (up to 1,000,000,000).";
        outHttpStatus = 400;
        return false;
    }

    std::string cleanDate = trim(date);
    if (!isValidDate(cleanDate)) {
        outError = "Invalid date. Use DD-MM-YYYY (e.g. 05-03-2025).";
        outHttpStatus = 400;
        return false;
    }

    std::string cleanDesc = sanitizeField(description);
    if (cleanDesc.empty() || cleanDesc.length() > 200) {
        outError = "Description cannot be empty (max 200 characters).";
        outHttpStatus = 400;
        return false;
    }

    bool isExpense = (state.transactions[idx].type == EXPENSE);
    if (isExpense && (category < 0 || category >= NUM_CATEGORIES)) {
        outError = "Please select a valid expense category.";
        outHttpStatus = 400;
        return false;
    }

    Transaction backup = state.transactions[idx];
    state.transactions[idx].amount = amount;
    state.transactions[idx].date = cleanDate;
    state.transactions[idx].description = cleanDesc;
    state.transactions[idx].category = isExpense ? category : -1;

    if (!saveTransactions(state)) {
        state.transactions[idx] = backup;
        outError = "Failed to save updated transaction.";
        outHttpStatus = 500;
        return false;
    }

    if (isExpense) {
        collectExpenseWarnings(state, userId, state.transactions[idx], outWarnings);
    }

    outTxn = state.transactions[idx];
    outHttpStatus = 200;
    return true;
}

bool deleteTransactionForUser(
    AppState& state,
    int userId,
    int txnId,
    std::string& outError,
    int& outHttpStatus
) {
    int idx = findUserTransactionIndexById(state, userId, txnId);
    if (idx < 0) {
        outError = "Transaction not found.";
        outHttpStatus = 404;
        return false;
    }

    Transaction backup = state.transactions[idx];
    state.transactions.erase(state.transactions.begin() + idx);
    if (!saveTransactions(state)) {
        state.transactions.insert(state.transactions.begin() + idx, backup);
        outError = "Failed to delete transaction from disk.";
        outHttpStatus = 500;
        return false;
    }

    outHttpStatus = 200;
    return true;
}

TransactionQueryResult queryTransactionsForUser(
    const AppState& state,
    int userId,
    const TransactionQuery& query
) {
    TransactionQueryResult res;
    std::vector<Transaction> userTxns = getUserTransactions(state, userId);
    res.totalUserCount = static_cast<int>(userTxns.size());
    res.totalIncome = 0.0;
    res.totalExpense = 0.0;
    res.net = 0.0;

    std::string qSearch = toLower(trim(query.search));
    std::string qType = toLower(trim(query.type));
    std::string qCatRaw = trim(query.category);
    int qCatIdx = -1;
    bool filterCat = (!qCatRaw.empty() && toLower(qCatRaw) != "all");
    if (filterCat) {
        qCatIdx = parseCategoryParam(qCatRaw);
    }
    std::string qMonth = trim(query.month);
    bool filterMonth = (!qMonth.empty() && toLower(qMonth) != "all");

    for (size_t i = 0; i < userTxns.size(); i++) {
        const Transaction& t = userTxns[i];

        if (qType == "income" && t.type != INCOME) continue;
        if (qType == "expense" && t.type != EXPENSE) continue;
        if (filterCat) {
            if (t.type != EXPENSE || qCatIdx < 0 || t.category != qCatIdx) continue;
        }
        if (filterMonth && getMonthKey(t.date) != qMonth) continue;

        if (!qSearch.empty()) {
            std::string descLower = toLower(t.description);
            std::string catLower = (t.type == INCOME) ? "income" : toLower(getCategoryName(t.category));
            std::string idStr = std::to_string(t.id);
            if (descLower.find(qSearch) == std::string::npos &&
                catLower.find(qSearch) == std::string::npos &&
                idStr.find(qSearch) == std::string::npos) {
                continue;
            }
        }

        res.items.push_back(t);
        if (t.type == INCOME) res.totalIncome += t.amount;
        else res.totalExpense += t.amount;
    }

    std::string sortMode = toLower(trim(query.sort));
    if (sortMode == "oldest") {
        std::sort(res.items.begin(), res.items.end(), [](const Transaction& a, const Transaction& b) {
            std::string ka = getDateSortKey(a.date);
            std::string kb = getDateSortKey(b.date);
            if (ka != kb) return ka < kb;
            return a.id < b.id;
        });
    } else if (sortMode == "highest") {
        std::sort(res.items.begin(), res.items.end(), [](const Transaction& a, const Transaction& b) {
            if (std::fabs(a.amount - b.amount) > TOLERANCE) return a.amount > b.amount;
            return a.id > b.id;
        });
    } else if (sortMode == "lowest") {
        std::sort(res.items.begin(), res.items.end(), [](const Transaction& a, const Transaction& b) {
            if (std::fabs(a.amount - b.amount) > TOLERANCE) return a.amount < b.amount;
            return a.id < b.id;
        });
    } else {
        // Default: newest first
        std::sort(res.items.begin(), res.items.end(), [](const Transaction& a, const Transaction& b) {
            std::string ka = getDateSortKey(a.date);
            std::string kb = getDateSortKey(b.date);
            if (ka != kb) return ka > kb;
            return a.id > b.id;
        });
    }

    if (query.limit > 0 && static_cast<int>(res.items.size()) > query.limit) {
        res.items.resize(static_cast<size_t>(query.limit));
    }

    res.totalIncome = roundToCents(res.totalIncome);
    res.totalExpense = roundToCents(res.totalExpense);
    double net = res.totalIncome - res.totalExpense;
    res.net = (net > -TOLERANCE && net < TOLERANCE) ? 0.0 : roundToCents(net);
    return res;
}
