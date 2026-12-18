#ifndef SPENDWISE_BUDGETS_H
#define SPENDWISE_BUDGETS_H

#include "structures.h"
#include <string>
#include <vector>

// Resolves monthly limits in integer paisa (checks exact YYYY-MM first, falls back to DEFAULT)
void getEffectiveBudgetLimits(
    const AppState& state,
    int userId,
    const std::string& monthKey,
    long long outLimits[NUM_CATEGORIES]
);

// Updates one or all category limits (paisa) for a user + month ("YYYY-MM" or "DEFAULT")
bool setUserBudgetLimits(
    AppState& state,
    int userId,
    const std::string& monthKey,
    const long long newLimits[NUM_CATEGORIES],
    const bool hasCategory[NUM_CATEGORIES],
    std::string& outError,
    int& outHttpStatus
);

// Evaluates 80% warning & >limit alert rules
BudgetAlert evaluateBudgetAlert(
    const std::vector<Transaction>& monthTransactions,
    const long long limits[NUM_CATEGORIES],
    int category
);

// Returns full status array for all 5 categories
std::vector<BudgetAlert> computeBudgetStatuses(
    const AppState& state,
    int userId,
    const std::string& monthKey
);

#endif // SPENDWISE_BUDGETS_H
