#include "calculations.h"

long long calculateTotal(const std::vector<Transaction>& list, int type) {
    long long total = 0;
    for (size_t i = 0; i < list.size(); i++) {
        if (list[i].type == type) {
            total += list[i].amount;
        }
    }
    return total;
}

long long calculateCategoryTotal(const std::vector<Transaction>& list, int category) {
    long long total = 0;
    for (size_t i = 0; i < list.size(); i++) {
        if (list[i].type == EXPENSE && list[i].category == category) {
            total += list[i].amount;
        }
    }
    return total;
}

long long calculateBalance(const std::vector<Transaction>& list) {
    return calculateTotal(list, INCOME) - calculateTotal(list, EXPENSE);
}

void computeHighestAndLowest(
    const std::vector<Transaction>& list,
    bool& hasExpense,
    Transaction& outHighest,
    Transaction& outLowest
) {
    int highestIdx = -1;
    int lowestIdx = -1;

    for (size_t i = 0; i < list.size(); i++) {
        if (list[i].type != EXPENSE) continue;
        if (highestIdx == -1 || list[i].amount > list[highestIdx].amount) {
            highestIdx = static_cast<int>(i);
        }
        if (lowestIdx == -1 || list[i].amount < list[lowestIdx].amount) {
            lowestIdx = static_cast<int>(i);
        }
    }

    if (highestIdx == -1) {
        hasExpense = false;
        return;
    }

    hasExpense = true;
    outHighest = list[highestIdx];
    outLowest = list[lowestIdx];
}

FinancialSummary computeSummary(const std::vector<Transaction>& list) {
    FinancialSummary s;
    s.incomeCount = 0;
    s.expenseCount = 0;
    s.topCategoryIndex = 0;
    s.hasExpense = false;

    for (int i = 0; i < NUM_CATEGORIES; i++) {
        s.categoryTotals[i] = 0;
        s.categoryPercents[i] = 0.0;
    }

    for (size_t i = 0; i < list.size(); i++) {
        if (list[i].type == INCOME) {
            s.incomeCount++;
        } else {
            s.expenseCount++;
            if (list[i].category >= 0 && list[i].category < NUM_CATEGORIES) {
                s.categoryTotals[list[i].category] += list[i].amount;
            }
        }
    }

    s.totalIncome = calculateTotal(list, INCOME);
    s.totalExpense = calculateTotal(list, EXPENSE);
    s.balance = s.totalIncome - s.totalExpense;
    s.savingsRate = (s.totalIncome > 0)
        ? ((static_cast<double>(s.balance) / static_cast<double>(s.totalIncome)) * 100.0)
        : 0.0;

    for (int i = 0; i < NUM_CATEGORIES; i++) {
        if (s.totalExpense > 0) {
            s.categoryPercents[i] =
                (static_cast<double>(s.categoryTotals[i]) / static_cast<double>(s.totalExpense)) * 100.0;
        }
        if (s.categoryTotals[i] > s.categoryTotals[s.topCategoryIndex]) {
            s.topCategoryIndex = i;
        }
    }

    computeHighestAndLowest(list, s.hasExpense, s.highestExpense, s.lowestExpense);
    return s;
}
