#include "predictions.h"
#include "budgets.h"
#include "calculations.h"
#include "helpers.h"
#include "transactions.h"

#include <cmath>
#include <unordered_map>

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
            newMonth.total = 0;
            newMonth.totalIncome = 0;
            for (int c = 0; c < NUM_CATEGORIES; c++) {
                newMonth.byCategory[c] = 0;
            }
            months.push_back(newMonth);
            position = static_cast<int>(months.size()) - 1;
        }

        if (t.type == INCOME) {
            months[position].totalIncome += t.amount;
        } else {
            months[position].total += t.amount;
            if (t.category >= 0 && t.category < NUM_CATEGORIES) {
                months[position].byCategory[t.category] += t.amount;
            }
        }
    }
}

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

// Iterative sum over months[start..end)
// category = -1 adds total expenses, category = -2 adds total income, 0..4 adds one category
long long sumMonths(const std::vector<MonthTotal>& months, int category, int start, int end) {
    if (start < 0) start = 0;
    if (end > static_cast<int>(months.size())) end = static_cast<int>(months.size());
    long long total = 0;
    for (int i = start; i < end; i++) {
        if (category == -2) {
            total += months[i].totalIncome;
        } else if (category >= 0 && category < NUM_CATEGORIES) {
            total += months[i].byCategory[category];
        } else {
            total += months[i].total;
        }
    }
    return total;
}

static long long roundedDividePaisa(long long totalPaisa, int count) {
    if (count <= 0) return 0;
    return std::llround(static_cast<double>(totalPaisa) / static_cast<double>(count));
}

PredictionResult computePrediction(
    const AppState& state,
    int userId,
    const std::string& mode,
    bool hasExplicitExclude,
    bool excludeLatestMonth
) {
    PredictionResult res;
    res.available = false;
    res.predictedTotal = 0;
    res.predictedIncome = 0;
    res.budgetCeiling = 0;
    res.currentBalance = 0;
    res.exceedsBalance = false;
    res.lowConfidence = false;
    res.excludeLatestApplied = false;
    for (int c = 0; c < NUM_CATEGORIES; c++) {
        res.predictedByCategory[c] = 0;
        res.budgetLimits[c] = 0;
    }

    std::string currentMonth = getCurrentMonthKey();
    res.targetMonth = getNextMonthKey(currentMonth);

    // Budget limits always come from targetMonth (falling back to DEFAULT per category)
    getEffectiveBudgetLimits(state, userId, res.targetMonth, res.budgetLimits);
    for (int c = 0; c < NUM_CATEGORIES; c++) {
        res.budgetCeiling += res.budgetLimits[c];
    }

    std::vector<Transaction> userTxns = getUserTransactions(state, userId);
    res.currentBalance = calculateBalance(userTxns);

    std::vector<MonthTotal> rawMonths;
    buildMonthlyTotals(userTxns, rawMonths, false);
    bubbleSortMonths(rawMonths);

    if (rawMonths.empty()) {
        res.reason = "No dated transactions found. Add some income or expenses first.";
        return res;
    }

    res.latestDataMonth = rawMonths.back().month;

    // Default excludeLatest to true when the latest data month equals the current (incomplete) calendar month
    bool shouldExclude = hasExplicitExclude
        ? excludeLatestMonth
        : (res.latestDataMonth == currentMonth);
    res.excludeLatestApplied = shouldExclude;

    // Build contiguous calendar month timeline from earliest data month up to max(currentMonth, latestDataMonth)
    std::unordered_map<std::string, MonthTotal> byKey;
    for (size_t i = 0; i < rawMonths.size(); i++) {
        byKey[rawMonths[i].month] = rawMonths[i];
    }

    std::string endMonth = (res.latestDataMonth > currentMonth) ? res.latestDataMonth : currentMonth;
    std::vector<MonthTotal> calendarMonths;
    std::string cursor = rawMonths.front().month;
    int guard = 0;
    while (cursor <= endMonth && guard < 2400) {
        auto it = byKey.find(cursor);
        if (it != byKey.end()) {
            calendarMonths.push_back(it->second);
        } else {
            MonthTotal emptyMonth;
            emptyMonth.month = cursor;
            emptyMonth.total = 0;
            emptyMonth.totalIncome = 0;
            for (int c = 0; c < NUM_CATEGORIES; c++) {
                emptyMonth.byCategory[c] = 0;
            }
            calendarMonths.push_back(emptyMonth);
        }
        std::string next = getNextMonthKey(cursor);
        if (next == cursor) break;
        cursor = next;
        guard++;
    }

    res.history = calendarMonths;

    int usable = static_cast<int>(calendarMonths.size());
    if (shouldExclude) {
        // Exclude the latest (current, incomplete) calendar month
        usable--;
        res.excludedMonth = endMonth;
    }

    if (usable <= 0) {
        res.reason = "Not enough complete calendar months for prediction.";
        return res;
    }

    res.lowConfidence = (usable == 1);

    int start = 0;
    if (toLower(trim(mode)) == "last3" && usable > 3) {
        start = usable - 3;
    }

    int monthsUsedCount = usable - start;
    for (int i = start; i < usable; i++) {
        res.monthsUsed.push_back(calendarMonths[i]);
    }

    res.predictedTotal = roundedDividePaisa(sumMonths(calendarMonths, -1, start, usable), monthsUsedCount);
    res.predictedIncome = roundedDividePaisa(sumMonths(calendarMonths, -2, start, usable), monthsUsedCount);

    for (int c = 0; c < NUM_CATEGORIES; c++) {
        res.predictedByCategory[c] = roundedDividePaisa(sumMonths(calendarMonths, c, start, usable), monthsUsedCount);
    }

    res.exceedsBalance = (res.predictedTotal > res.currentBalance);
    res.available = true;
    return res;
}
