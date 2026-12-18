#include "calculations.h"
#include "helpers.h"

// Recursively adds up the amounts of all transactions of one type (preserved from SpendWise_Final.cpp)
double calculateTotalRecursive(const std::vector<Transaction>& list, int type, int index) {
    if (index < 0 || static_cast<size_t>(index) >= list.size()) {
        return 0.0;
    }
    if (list[index].type == type) {
        return list[index].amount + calculateTotalRecursive(list, type, index + 1);
    }
    return calculateTotalRecursive(list, type, index + 1);
}

// Recursively adds up the expenses of one category (preserved from SpendWise_Final.cpp)
double calculateCategoryTotalRecursive(const std::vector<Transaction>& list, int category, int index) {
    if (index < 0 || static_cast<size_t>(index) >= list.size()) {
        return 0.0;
    }
    if (list[index].type == EXPENSE && list[index].category == category) {
        return list[index].amount + calculateCategoryTotalRecursive(list, category, index + 1);
    }
    return calculateCategoryTotalRecursive(list, category, index + 1);
}

// Computes remaining balance with floating-point tolerance (preserved from showBalance)
double calculateBalance(const std::vector<Transaction>& list) {
    double income = calculateTotalRecursive(list, INCOME, 0);
    double expense = calculateTotalRecursive(list, EXPENSE, 0);
    double balance = income - expense;
    if (balance > -TOLERANCE && balance < TOLERANCE) {
        return 0.0;
    }
    return roundToCents(balance);
}

// Finds highest and lowest expense (preserved from showHighestLowest)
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

// Computes full financial summary (preserved from showSummary)
FinancialSummary computeSummary(const std::vector<Transaction>& list) {
    FinancialSummary s;
    s.incomeCount = 0;
    s.expenseCount = 0;
    s.topCategoryIndex = 0;
    s.hasExpense = false;

    for (int i = 0; i < NUM_CATEGORIES; i++) {
        s.categoryTotals[i] = 0.0;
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

    s.totalIncome = roundToCents(calculateTotalRecursive(list, INCOME, 0));
    s.totalExpense = roundToCents(calculateTotalRecursive(list, EXPENSE, 0));
    s.balance = calculateBalance(list);
    s.savingsRate = (s.totalIncome > 0.0) ? ((s.balance / s.totalIncome) * 100.0) : 0.0;

    for (int i = 0; i < NUM_CATEGORIES; i++) {
        s.categoryTotals[i] = roundToCents(s.categoryTotals[i]);
        if (s.totalExpense > 0.0) {
            s.categoryPercents[i] = (s.categoryTotals[i] / s.totalExpense) * 100.0;
        }
        if (s.categoryTotals[i] > s.categoryTotals[s.topCategoryIndex]) {
            s.topCategoryIndex = i;
        }
    }

    computeHighestAndLowest(list, s.hasExpense, s.highestExpense, s.lowestExpense);
    return s;
}
