#ifndef SPENDWISE_PREDICTIONS_H
#define SPENDWISE_PREDICTIONS_H

#include "structures.h"
#include <string>
#include <vector>

void buildMonthlyTotals(
    const std::vector<Transaction>& list,
    std::vector<MonthTotal>& months,
    bool expensesOnlyMonths
);
void bubbleSortMonths(std::vector<MonthTotal>& months);
long long sumMonths(const std::vector<MonthTotal>& months, int category, int start, int end);

// Runs the SpendWise prediction logic for an authenticated user.
// If hasExplicitExclude is false, excludeLatest defaults to true when the latest data month equals the current calendar month.
PredictionResult computePrediction(
    const AppState& state,
    int userId,
    const std::string& mode,   // "all" or "last3"
    bool hasExplicitExclude,
    bool excludeLatestMonth
);

#endif // SPENDWISE_PREDICTIONS_H
