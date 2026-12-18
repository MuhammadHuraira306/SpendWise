#ifndef SPENDWISE_STORAGE_H
#define SPENDWISE_STORAGE_H

#include "structures.h"
#include <string>

bool ensureDataDirectory(const std::string& dataDir);
bool atomicWriteFile(const std::string& targetPath, const std::string& content);

// Caller must hold state.dataMutex when calling load/save helpers after startup
void loadAllData(AppState& state);

void loadUsers(AppState& state);
bool saveUsers(const AppState& state);

void loadTransactions(AppState& state);
bool saveTransactions(const AppState& state);

void loadBudgets(AppState& state);
bool saveBudgets(const AppState& state);

void loadSessions(AppState& state);
bool saveSessions(const AppState& state);

#endif // SPENDWISE_STORAGE_H
