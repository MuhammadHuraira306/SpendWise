#include "storage.h"
#include "helpers.h"

#include <cstdio>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <sstream>
#include <unordered_map>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#else
#include <sys/stat.h>
#endif

static std::string joinPath(const std::string& dir, const std::string& filename) {
    if (dir.empty()) return filename;
    char last = dir.back();
    if (last == '/' || last == '\\') return dir + filename;
    return dir + "/" + filename;
}

bool ensureDataDirectory(const std::string& dataDir) {
    std::error_code ec;
    if (std::filesystem::exists(dataDir, ec)) {
        return std::filesystem::is_directory(dataDir, ec);
    }
    return std::filesystem::create_directories(dataDir, ec);
}

// Writes to <target>.tmp first and atomically replaces <target> to prevent file truncation on crash
bool atomicWriteFile(const std::string& targetPath, const std::string& content) {
    std::string tempPath = targetPath + ".tmp";

    std::ofstream out(tempPath, std::ios::binary | std::ios::trunc);
    if (!out) {
        std::cerr << "[storage] Error opening temp file for write: " << tempPath << std::endl;
        return false;
    }

    out.write(content.data(), static_cast<std::streamsize>(content.size()));
    out.flush();
    bool writeOk = out.good();
    out.close();

    if (!writeOk || out.fail()) {
        std::cerr << "[storage] Error writing temp file: " << tempPath << std::endl;
        std::remove(tempPath.c_str());
        return false;
    }

#ifdef _WIN32
    if (!MoveFileExA(tempPath.c_str(), targetPath.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
        std::cerr << "[storage] MoveFileExA failed for: " << targetPath << std::endl;
        std::remove(tempPath.c_str());
        return false;
    }
#else
    ::chmod(tempPath.c_str(), S_IRUSR | S_IWUSR);
    if (std::rename(tempPath.c_str(), targetPath.c_str()) != 0) {
        std::cerr << "[storage] rename failed for: " << targetPath << std::endl;
        std::remove(tempPath.c_str());
        return false;
    }
#endif
    return true;
}

static bool userIdExists(const std::vector<User>& users, int userId) {
    for (size_t i = 0; i < users.size(); i++) {
        if (users[i].id == userId) return true;
    }
    return false;
}

static bool emailExists(const std::vector<User>& users, const std::string& emailLower) {
    for (size_t i = 0; i < users.size(); i++) {
        if (users[i].email == emailLower) return true;
    }
    return false;
}

static bool transactionIdExists(const std::vector<Transaction>& list, int id) {
    for (size_t i = 0; i < list.size(); i++) {
        if (list[i].id == id) return true;
    }
    return false;
}

static bool isValidHex64(const std::string& s) {
    if (s.length() != 64) return false;
    for (size_t i = 0; i < s.length(); i++) {
        char c = s[i];
        bool ok = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
        if (!ok) return false;
    }
    return true;
}

// users.txt format: user_id|name|email|password_hash|date_format
void loadUsers(AppState& state) {
    state.users.clear();
    std::string path = joinPath(state.dataDir, "users.txt");
    std::ifstream inFile(path);
    if (!inFile) {
        return;
    }

    std::string line;
    int skipped = 0;
    while (std::getline(inFile, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (line.empty()) continue;

        std::vector<std::string> parts = splitLine(line, '|');
        if (parts.size() != 4 && parts.size() != 5) {
            skipped++;
            continue;
        }

        User u;
        if (!parseStrictInt(parts[0], u.id) || u.id <= 0 || userIdExists(state.users, u.id)) {
            skipped++;
            continue;
        }
        u.name = sanitizeField(parts[1]);
        std::string rawEmail = parts[2];
        if (!isValidEmail(rawEmail)) {
            skipped++;
            continue;
        }
        u.email = toLower(trim(rawEmail));
        u.passwordHash = trim(parts[3]);
        u.dateFormat = (parts.size() == 5 && isValidDateFormat(trim(parts[4])))
            ? trim(parts[4])
            : "MMM DD, YYYY";

        if (u.name.empty() || utf8Length(u.name) > 80 || u.passwordHash.empty() || emailExists(state.users, u.email)) {
            skipped++;
            continue;
        }

        state.users.push_back(u);
    }

    std::cout << "[storage] Loaded " << state.users.size() << " user(s)";
    if (skipped > 0) std::cout << " (" << skipped << " invalid skipped)";
    std::cout << std::endl;
}

bool saveUsers(const AppState& state) {
    std::ostringstream oss;
    for (size_t i = 0; i < state.users.size(); i++) {
        const User& u = state.users[i];
        oss << u.id << "|"
            << sanitizeField(u.name) << "|"
            << toLower(trim(u.email)) << "|"
            << sanitizeField(u.passwordHash) << "|"
            << (isValidDateFormat(u.dateFormat) ? u.dateFormat : "MMM DD, YYYY")
            << "\n";
    }
    return atomicWriteFile(joinPath(state.dataDir, "users.txt"), oss.str());
}

// transactions.txt format: user_id|transaction_id|type|amount|category|date|description
void loadTransactions(AppState& state) {
    state.transactions.clear();
    std::string path = joinPath(state.dataDir, "transactions.txt");
    std::ifstream inFile(path);
    if (!inFile) {
        return;
    }

    std::unordered_map<int, int> userCounts;
    std::string line;
    int skipped = 0;
    while (std::getline(inFile, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (line.empty()) continue;

        std::vector<std::string> parts = splitLine(line, '|');
        if (parts.size() != 7) {
            skipped++;
            continue;
        }

        Transaction t;
        if (!parseStrictInt(parts[0], t.userId) || t.userId <= 0) {
            skipped++;
            continue;
        }
        if (userCounts[t.userId] >= MAX_TRANSACTIONS) {
            skipped++;
            continue;
        }
        if (!parseStrictInt(parts[1], t.id) || t.id <= 0 || transactionIdExists(state.transactions, t.id)) {
            skipped++;
            continue;
        }

        if (parts[2] == "Income") {
            t.type = INCOME;
        } else if (parts[2] == "Expense") {
            t.type = EXPENSE;
        } else {
            skipped++;
            continue;
        }

        double rawAmount = 0.0;
        if (!parseStrictDouble(parts[3], rawAmount) || !(rawAmount > 0.0 && rawAmount <= MAX_AMOUNT)) {
            skipped++;
            continue;
        }
        long long paisa = rupeesToPaisa(rawAmount);
        if (paisa <= 0 || paisa > MAX_AMOUNT_PAISA) {
            skipped++;
            continue;
        }
        t.amount = paisa;

        t.category = getCategoryIndex(parts[4]);
        t.date = trim(parts[5]);
        t.description = sanitizeField(parts[6]);

        if (!isValidDate(t.date) || !isDateWithinAllowedFuture(t.date) ||
            t.description.empty() || utf8Length(t.description) > 200) {
            skipped++;
            continue;
        }
        if (t.type == EXPENSE && (t.category < 0 || t.category >= NUM_CATEGORIES)) {
            skipped++;
            continue;
        }
        if (t.type == INCOME && parts[4] != "N/A") {
            skipped++;
            continue;
        }

        state.transactions.push_back(t);
        userCounts[t.userId]++;
    }

    std::cout << "[storage] Loaded " << state.transactions.size() << " transaction(s)";
    if (skipped > 0) std::cout << " (" << skipped << " invalid skipped)";
    std::cout << std::endl;
}

bool saveTransactions(const AppState& state) {
    std::ostringstream oss;
    for (size_t i = 0; i < state.transactions.size(); i++) {
        const Transaction& t = state.transactions[i];
        oss << t.userId << "|"
            << t.id << "|"
            << getTypeName(t.type) << "|"
            << formatPaisaTwoDecimals(t.amount) << "|"
            << getCategoryName(t.category) << "|"
            << t.date << "|"
            << sanitizeField(t.description)
            << "\n";
    }
    return atomicWriteFile(joinPath(state.dataDir, "transactions.txt"), oss.str());
}

// budgets.txt format: user_id|category|month|budget_limit
void loadBudgets(AppState& state) {
    state.budgets.clear();
    std::string path = joinPath(state.dataDir, "budgets.txt");
    std::ifstream inFile(path);
    if (!inFile) {
        return;
    }

    std::string line;
    int skipped = 0;
    while (std::getline(inFile, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (line.empty()) continue;

        std::vector<std::string> parts = splitLine(line, '|');
        if (parts.size() != 4) {
            skipped++;
            continue;
        }

        BudgetRecord b;
        if (!parseStrictInt(parts[0], b.userId) || b.userId <= 0) {
            skipped++;
            continue;
        }
        b.category = getCategoryIndex(trim(parts[1]));
        b.month = trim(parts[2]);
        double rawLimit = 0.0;
        if (!parseStrictDouble(parts[3], rawLimit) || rawLimit < 0.0 || rawLimit > MAX_AMOUNT) {
            skipped++;
            continue;
        }
        long long limitPaisa = rupeesToPaisa(rawLimit);
        if (limitPaisa < 0 || limitPaisa > MAX_AMOUNT_PAISA) {
            skipped++;
            continue;
        }
        b.limit = limitPaisa;

        if (b.category < 0 || b.category >= NUM_CATEGORIES) {
            skipped++;
            continue;
        }
        if (b.month != DEFAULT_BUDGET_MONTH && !isValidMonthKey(b.month)) {
            skipped++;
            continue;
        }

        bool replaced = false;
        for (size_t i = 0; i < state.budgets.size(); i++) {
            if (state.budgets[i].userId == b.userId &&
                state.budgets[i].category == b.category &&
                state.budgets[i].month == b.month) {
                state.budgets[i].limit = b.limit;
                replaced = true;
                break;
            }
        }
        if (!replaced) {
            state.budgets.push_back(b);
        }
    }

    std::cout << "[storage] Loaded " << state.budgets.size() << " budget record(s)";
    if (skipped > 0) std::cout << " (" << skipped << " invalid skipped)";
    std::cout << std::endl;
}

bool saveBudgets(const AppState& state) {
    std::ostringstream oss;
    for (size_t i = 0; i < state.budgets.size(); i++) {
        const BudgetRecord& b = state.budgets[i];
        oss << b.userId << "|"
            << getCategoryName(b.category) << "|"
            << b.month << "|"
            << formatPaisaTwoDecimals(b.limit)
            << "\n";
    }
    return atomicWriteFile(joinPath(state.dataDir, "budgets.txt"), oss.str());
}

// sessions.txt format: token_hash|user_id|expires_at
void loadSessions(AppState& state) {
    state.sessions.clear();
    std::string path = joinPath(state.dataDir, "sessions.txt");
    std::ifstream inFile(path);
    if (!inFile) {
        return;
    }

    long long now = getCurrentUnixTime();
    std::string line;
    int skipped = 0;
    while (std::getline(inFile, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (line.empty()) continue;

        std::vector<std::string> parts = splitLine(line, '|');
        if (parts.size() != 3) {
            skipped++;
            continue;
        }

        Session s;
        s.tokenHash = toLower(trim(parts[0]));
        if (!isValidHex64(s.tokenHash)) {
            skipped++;
            continue;
        }
        if (!parseStrictInt(parts[1], s.userId) || s.userId <= 0 || !userIdExists(state.users, s.userId)) {
            skipped++;
            continue;
        }
        if (!parseStrictLongLong(parts[2], s.expiresAt) || s.expiresAt <= now) {
            skipped++;
            continue;
        }

        bool duplicate = false;
        for (size_t i = 0; i < state.sessions.size(); i++) {
            if (state.sessions[i].tokenHash == s.tokenHash) {
                duplicate = true;
                break;
            }
        }
        if (duplicate) {
            skipped++;
            continue;
        }

        state.sessions.push_back(s);
    }

    // Rewrite file immediately if any expired/invalid sessions were pruned
    if (skipped > 0) {
        saveSessions(state);
    }

    std::cout << "[storage] Loaded " << state.sessions.size() << " active session(s)";
    if (skipped > 0) std::cout << " (" << skipped << " expired/invalid removed)";
    std::cout << std::endl;
}

bool saveSessions(const AppState& state) {
    std::ostringstream oss;
    long long now = getCurrentUnixTime();
    for (size_t i = 0; i < state.sessions.size(); i++) {
        const Session& s = state.sessions[i];
        if (s.expiresAt <= now) continue;
        oss << s.tokenHash << "|"
            << s.userId << "|"
            << s.expiresAt
            << "\n";
    }
    return atomicWriteFile(joinPath(state.dataDir, "sessions.txt"), oss.str());
}

void loadAllData(AppState& state) {
    ensureDataDirectory(state.dataDir);
    loadUsers(state);
    loadTransactions(state);
    loadBudgets(state);
    loadSessions(state);
}
