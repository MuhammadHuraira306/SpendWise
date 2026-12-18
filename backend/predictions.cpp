#include "predictions.h"
#include "budgets.h"
#include "calculations.h"
#include "helpers.h"
#include "transactions.h"

// Groups transactions by YYYY-MM month key (preserved from SpendWise_Final.cpp)
// If expensesOnlyMonths is true, only months with valid expenses are included (original prediction rule)
void buildMonthlyTotals(
    const std::vector<Transaction>& list,
    std::vector<MonthTotal>& months,
    bool expensesOnlyMonths
) {
    months.clear();

    for (size_t i = 0; i < list.size(); i++) {
        const Transaction& t = list[i];
        if (!isValidDate(t.date)) continue;
        if (expensesOnlyMonths && t.type != EXPENSE) continue;

        std::string key = getMonthKey(t.date);
        int position = -1;
        for (size_t m = 0; m < months.size(); m++) {
            if (months[m].month == key) {
                position = static_cast<int>(m);
                break;
            }
        }

        if (position == -1) {
            MonthTotal newMonth;
            newMonth.month = key;
            newMonth.total = 0.0;
            newMonth.totalIncome = 0.0;
            for (int c = 0; c < NUM_CATEGORIES; c++) {
                newMonth.byCategory[c] = 0.0;
            }
            months.push_back(newMonth);
            position = static_cast<int>(months.size()) - 1;
        }

        if (t.type == INCOME) {
            months[position].totalIncome = roundToCents(months[position].totalIncome + t.amount);
        } else {
            months[position].total = roundToCents(months[position].total + t.amount);
            if (t.category >= 0 && t.category < NUM_CATEGORIES) {
                months[position].byCategory[t.category] = roundToCents(
                    months[position].byCategory[t.category] + t.amount
                );
            }
        }
    }
}

// Sorts the months from oldest to newest using Bubble Sort (preserved from SpendWise_Final.cpp)
void bubbleSortMonths(std::vector<MonthTotal>& months) {
    int size = static_cast<int>(months.size());
    for (int p = 0; p < size - 1; p++) {
        for (int j = 0; j < size - p - 1; j++) {
            if (months[j].month > months[j + 1].month) {
                MonthTotal temp = months[j];
                months[j] = months[j + 1];
                months[j + 1] = temp;
            }
        }
    }
}

// Recursively adds up months from index up to (not including) end (preserved from SpendWise_Final.cpp)
// category = -1 adds total expenses, category = -2 adds total income, 0..4 adds one category
double sumMonthsRecursive(const std::vector<MonthTotal>& months, int category, int index, int end) {
    if (index >= end) return 0.0;

    double value = months[index].total;
    if (category == -2) {
        value = months[index].totalIncome;
    } else if (category >= 0 && category < NUM_CATEGORIES) {
        value = months[index].byCategory[category];
    }

    return value + sumMonthsRecursive(months, category, index + 1, end);
}

// Exact port of SpendWise_Final.cpp showPrediction()
PredictionResult computePrediction(
    const AppState& state,
    int userId,
    const std::string& mode,
    bool excludeLatestMonth
) {
    PredictionResult res;
    res.available = false;
    res.predictedTotal = 0.0;
    res.predictedIncome = 0.0;
    res.budgetCeiling = 0.0;
    res.currentBalance = 0.0;
    res.exceedsBalance = false;
    res.lowConfidence = false;
    for (int c = 0; c < NUM_CATEGORIES; c++) {
        res.predictedByCategory[c] = 0.0;
        res.budgetLimits[c] = 0.0;
    }

    std::vector<Transaction> userTxns = getUserTransactions(state, userId);
    res.currentBalance = calculateBalance(userTxns);

    // Build full monthly history (including income for the same months)
    std::vector<MonthTotal> allMonths;
    buildMonthlyTotals(userTxns, allMonths, false);
    bubbleSortMonths(allMonths);

    // Filter to months containing expenses for the original prediction formula
    std::vector<MonthTotal> expenseMonths;
    for (size_t i = 0; i < allMonths.size(); i++) {
        if (allMonths[i].total > 0.0) {
            expenseMonths.push_back(allMonths[i]);
        }
    }

    res.history = expenseMonths;

    int monthCount = static_cast<int>(expenseMonths.size());
    if (monthCount == 0) {
        res.reason = "No dated expenses found. Add some expenses first.";
        return res;
    }

    std::string latestMonth = expenseMonths[monthCount - 1].month;
    res.targetMonth = getNextMonthKey(latestMonth);

    // Use the latest month's effective budget limits for comparison
    getEffectiveBudgetLimits(state, userId, latestMonth, res.budgetLimits);
    for (int c = 0; c < NUM_CATEGORIES; c++) {
        res.budgetCeiling += res.budgetLimits[c];
    }
    res.budgetCeiling = roundToCents(res.budgetCeiling);

    int usable = monthCount;
    if (excludeLatestMonth) {
        usable--;
        res.excludedMonth = latestMonth;
    }

    if (usable <= 0) {
        res.reason = "Not enough complete months for prediction.";
        return res;
    }

    res.lowConfidence = (usable == 1);

    int start = 0;
    if (toLower(trim(mode)) == "last3" && usable > 3) {
        start = usable - 3;
    }

    int monthsUsedCount = usable - start;
    for (int i = start; i < usable; i++) {
        res.monthsUsed.push_back(expenseMonths[i]);
    }

    res.predictedTotal = roundToCents(
        sumMonthsRecursive(expenseMonths, -1, start, usable) / monthsUsedCount
    );
    res.predictedIncome = roundToCents(
        sumMonthsRecursive(expenseMonths, -2, start, usable) / monthsUsedCount
    );

    for (int c = 0; c < NUM_CATEGORIES; c++) {
        res.predictedByCategory[c] = roundToCents(
            sumMonthsRecursive(expenseMonths, c, start, usable) / monthsUsedCount
        );
    }

    res.exceedsBalance = (res.predictedTotal > res.currentBalance + TOLERANCE);
    res.available = true;
    return res;
}
