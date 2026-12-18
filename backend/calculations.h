#ifndef SPENDWISE_CALCULATIONS_H
#define SPENDWISE_CALCULATIONS_H

#include "structures.h"
#include <vector>

// Preserved recursive calculation functions from SpendWise_Final.cpp
double calculateTotalRecursive(const std::vector<Transaction>& list, int type, int index);
double calculateCategoryTotalRecursive(const std::vector<Transaction>& list, int category, int index);

double calculateBalance(const std::vector<Transaction>& list);
void computeHighestAndLowest(
    const std::vector<Transaction>& list,
    bool& hasExpense,
    Transaction& outHighest,
    Transaction& outLowest
);
FinancialSummary computeSummary(const std::vector<Transaction>& list);

#endif // SPENDWISE_CALCULATIONS_H
