#ifndef SPENDWISE_PREDICTIONS_H
#define SPENDWISE_PREDICTIONS_H

#include "structures.h"
#include <string>
#include <vector>

// Preserved from SpendWise_Final.cpp (extended with totalIncome in MonthTotal)
void buildMonthlyTotals(
    const std::vector<Transaction>& list,
    std::vector<MonthTotal>& months,
    bool expensesOnlyMonths
);
void bubbleSortMonths(std::vector<MonthTotal>& months);
double sumMonthsRecursive(const std::vector<MonthTotal>& months, int category, int index, int end);

// Runs the complete SpendWise prediction logic for an authenticated user
PredictionResult computePrediction(
    const AppState& state,
    int userId,
    const std::string& mode,   // "all" or "last3"
    bool excludeLatestMonth
);

#endif // SPENDWISE_PREDICTIONS_H
