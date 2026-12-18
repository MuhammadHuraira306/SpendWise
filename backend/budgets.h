#ifndef SPENDWISE_BUDGETS_H
#define SPENDWISE_BUDGETS_H

#include "structures.h"
#include <string>
#include <vector>

// Resolves monthly limits for a user (checks exact YYYY-MM first, falls back to DEFAULT)
void getEffectiveBudgetLimits(
    const AppState& state,
    int userId,
    const std::string& monthKey,
    double outLimits[NUM_CATEGORIES]
);

// Updates one or all category limits for a user + month ("YYYY-MM" or "DEFAULT")
bool setUserBudgetLimits(
    AppState& state,
    int userId,
    const std::string& monthKey,
    const double newLimits[NUM_CATEGORIES],
    const bool hasCategory[NUM_CATEGORIES],
    std::string& outError,
    int& outHttpStatus
);

// Evaluates 80% warning & >limit+TOLERANCE alert rules (preserved from checkBudgetWarning)
BudgetAlert evaluateBudgetAlert(
    const std::vector<Transaction>& monthTransactions,
    const double limits[NUM_CATEGORIES],
    int category
);

// Returns full status array for all 5 categories
std::vector<BudgetAlert> computeBudgetStatuses(
    const AppState& state,
    int userId,
    const std::string& monthKey
);

#endif // SPENDWISE_BUDGETS_H
