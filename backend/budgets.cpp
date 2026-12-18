#include "budgets.h"
#include "calculations.h"
#include "helpers.h"
#include "storage.h"
#include "transactions.h"

#include <cmath>

void getEffectiveBudgetLimits(
    const AppState& state,
    int userId,
    const std::string& monthKey,
    double outLimits[NUM_CATEGORIES]
) {
    bool foundExact[NUM_CATEGORIES];
    for (int c = 0; c < NUM_CATEGORIES; c++) {
        outLimits[c] = 0.0;
        foundExact[c] = false;
    }

    // Pass 1: exact month matches
    for (size_t i = 0; i < state.budgets.size(); i++) {
        const BudgetRecord& b = state.budgets[i];
        if (b.userId == userId && b.month == monthKey && b.category >= 0 && b.category < NUM_CATEGORIES) {
            outLimits[b.category] = b.limit;
            foundExact[b.category] = true;
        }
    }

    // Pass 2: fallback to DEFAULT standing limits where no exact month override exists
    if (monthKey != DEFAULT_BUDGET_MONTH) {
        for (size_t i = 0; i < state.budgets.size(); i++) {
            const BudgetRecord& b = state.budgets[i];
            if (b.userId == userId && b.month == DEFAULT_BUDGET_MONTH &&
                b.category >= 0 && b.category < NUM_CATEGORIES && !foundExact[b.category]) {
                outLimits[b.category] = b.limit;
            }
        }
    }
}

bool setUserBudgetLimits(
    AppState& state,
    int userId,
    const std::string& monthKey,
    const double newLimits[NUM_CATEGORIES],
    const bool hasCategory[NUM_CATEGORIES],
    std::string& outError,
    int& outHttpStatus
) {
    if (monthKey != DEFAULT_BUDGET_MONTH && !isValidMonthKey(monthKey)) {
        outError = "Invalid month format. Use YYYY-MM or DEFAULT.";
        outHttpStatus = 400;
        return false;
    }

    for (int c = 0; c < NUM_CATEGORIES; c++) {
        if (!hasCategory[c]) continue;
        if (!std::isfinite(newLimits[c]) || newLimits[c] < 0.0 || newLimits[c] > MAX_AMOUNT) {
            outError = std::string("Invalid budget limit for ") + CATEGORY_NAMES[c] +
                       ". Enter 0 or a positive number (up to 1,000,000,000).";
            outHttpStatus = 400;
            return false;
        }
    }

    std::vector<BudgetRecord> backup = state.budgets;

    for (int c = 0; c < NUM_CATEGORIES; c++) {
        if (!hasCategory[c]) continue;
        double rounded = roundToCents(newLimits[c]);

        bool found = false;
        for (size_t i = 0; i < state.budgets.size(); i++) {
            if (state.budgets[i].userId == userId &&
                state.budgets[i].category == c &&
                state.budgets[i].month == monthKey) {
                if (rounded == 0.0) {
                    state.budgets[i].limit = 0.0; // Explicit 0 overrides DEFAULT fallback for that month
                } else {
                    state.budgets[i].limit = rounded;
                }
                found = true;
                break;
            }
        }

        if (!found) {
            BudgetRecord rec;
            rec.userId = userId;
            rec.category = c;
            rec.month = monthKey;
            rec.limit = rounded;
            state.budgets.push_back(rec);
        }
    }

    if (!saveBudgets(state)) {
        state.budgets.swap(backup);
        outError = "Failed to save budget limits to disk.";
        outHttpStatus = 500;
        return false;
    }

    outHttpStatus = 200;
    return true;
}

// Preserves original 80% warning & >limit+TOLERANCE alert rule from SpendWise_Final.cpp
BudgetAlert evaluateBudgetAlert(
    const std::vector<Transaction>& monthTransactions,
    const double limits[NUM_CATEGORIES],
    int category
) {
    BudgetAlert a;
    a.category = category;
    a.spent = 0.0;
    a.limit = 0.0;
    a.remaining = 0.0;
    a.percentUsed = 0.0;
    a.level = "none";
    a.message = "No limit set";

    if (category < 0 || category >= NUM_CATEGORIES) {
        return a;
    }

    a.spent = roundToCents(calculateCategoryTotalRecursive(monthTransactions, category, 0));
    a.limit = roundToCents(limits[category]);

    if (a.limit <= 0.0) {
        return a;
    }

    a.percentUsed = (a.spent / a.limit) * 100.0;
    if (a.spent > a.limit + TOLERANCE) {
        double over = roundToCents(a.spent - a.limit);
        a.remaining = -over;
        a.level = "exceeded";
        a.message = std::string("BUDGET ALERT: you have exceeded your ") +
                    CATEGORY_NAMES[category] + " budget by Rs. " +
                    formatAmountTwoDecimals(over) + "!";
    } else if (a.spent >= 0.8 * a.limit) {
        double rem = a.limit - a.spent;
        a.remaining = (rem < 0.0) ? 0.0 : roundToCents(rem);
        a.level = "warning";
        a.message = "Heads up: you have used " +
                    formatAmountTwoDecimals(a.percentUsed) + "% of your " +
                    CATEGORY_NAMES[category] + " budget.";
    } else {
        double rem = a.limit - a.spent;
        a.remaining = (rem < 0.0) ? 0.0 : roundToCents(rem);
        a.level = "ok";
        a.message = "OK, Rs. " + formatAmountTwoDecimals(a.remaining) + " left";
    }

    return a;
}

std::vector<BudgetAlert> computeBudgetStatuses(
    const AppState& state,
    int userId,
    const std::string& monthKey
) {
    double limits[NUM_CATEGORIES];
    getEffectiveBudgetLimits(state, userId, monthKey, limits);
    std::vector<Transaction> monthTxns = getUserTransactionsForMonth(state, userId, monthKey);

    std::vector<BudgetAlert> result;
    result.reserve(NUM_CATEGORIES);
    for (int c = 0; c < NUM_CATEGORIES; c++) {
        result.push_back(evaluateBudgetAlert(monthTxns, limits, c));
    }
    return result;
}
