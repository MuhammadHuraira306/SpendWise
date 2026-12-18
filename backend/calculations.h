#ifndef SPENDWISE_CALCULATIONS_H
#define SPENDWISE_CALCULATIONS_H

#include "structures.h"
#include <vector>

// Iterative calculation helpers (amounts in integer paisa)
long long calculateTotal(const std::vector<Transaction>& list, int type);
long long calculateCategoryTotal(const std::vector<Transaction>& list, int category);
long long calculateBalance(const std::vector<Transaction>& list);

void computeHighestAndLowest(
    const std::vector<Transaction>& list,
    bool& hasExpense,
    Transaction& outHighest,
    Transaction& outLowest
);
FinancialSummary computeSummary(const std::vector<Transaction>& list);

#endif // SPENDWISE_CALCULATIONS_H
