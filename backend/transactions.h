#ifndef SPENDWISE_TRANSACTIONS_H
#define SPENDWISE_TRANSACTIONS_H

#include "structures.h"
#include <string>
#include <vector>

// Helpers (caller holds state.dataMutex)
std::vector<Transaction> getUserTransactions(const AppState& state, int userId);
std::vector<Transaction> getUserTransactionsForMonth(
    const AppState& state,
    int userId,
    const std::string& monthKey
);
int generateNextId(const std::vector<Transaction>& list);
int findIndexById(const std::vector<Transaction>& list, int id);
int findUserTransactionIndexById(const AppState& state, int userId, int id);

// User-scoped CRUD (amounts in rupees converted to integer paisa internally)
bool addTransactionForUser(
    AppState& state,
    int userId,
    int type,
    double rawAmount,
    int category,
    const std::string& date,
    const std::string& description,
    Transaction& outTxn,
    std::vector<TransactionWarning>& outWarnings,
    std::string& outError,
    int& outHttpStatus
);

bool updateTransactionForUser(
    AppState& state,
    int userId,
    int txnId,
    double rawAmount,
    int category,
    const std::string& date,
    const std::string& description,
    Transaction& outTxn,
    std::vector<TransactionWarning>& outWarnings,
    std::string& outError,
    int& outHttpStatus
);

bool deleteTransactionForUser(
    AppState& state,
    int userId,
    int txnId,
    std::string& outError,
    int& outHttpStatus
);

// Search, filter, and sort
TransactionQueryResult queryTransactionsForUser(
    const AppState& state,
    int userId,
    const TransactionQuery& query
);

#endif // SPENDWISE_TRANSACTIONS_H
