#include "auth.h"
#include "helpers.h"
#include "storage.h"
#include "monocypher.h"

#include <cstdint>
#include <vector>

static const uint32_t ARGON2_BLOCKS = 16384; // 16 MiB work area
static const uint32_t ARGON2_PASSES = 3;
static const uint32_t ARGON2_LANES  = 1;
static const size_t   SALT_BYTES    = 16;
static const size_t   HASH_BYTES    = 32;

// Fixed dummy Argon2id hash with identical parameters so unknown emails take the same time
static const char DUMMY_ARGON2_HASH[] =
    "argon2id$000102030405060708090a0b0c0d0e0f$"
    "0000000000000000000000000000000000000000000000000000000000000000";

static std::string computeArgon2idHex(const std::string& password, const std::vector<uint8_t>& salt) {
    uint8_t hash[HASH_BYTES];
    std::vector<uint8_t> workArea(static_cast<size_t>(ARGON2_BLOCKS) * 1024);

    crypto_argon2_config config;
    config.algorithm = CRYPTO_ARGON2_ID;
    config.nb_blocks = ARGON2_BLOCKS;
    config.nb_passes = ARGON2_PASSES;
    config.nb_lanes  = ARGON2_LANES;

    crypto_argon2_inputs inputs;
    inputs.pass      = reinterpret_cast<const uint8_t*>(password.data());
    inputs.salt      = salt.data();
    inputs.pass_size = static_cast<uint32_t>(password.size());
    inputs.salt_size = static_cast<uint32_t>(salt.size());

    crypto_argon2(hash, HASH_BYTES, workArea.data(), config, inputs, crypto_argon2_no_extras);

    crypto_wipe(workArea.data(), workArea.size());
    std::string hex = bytesToHex(hash, HASH_BYTES);
    crypto_wipe(hash, sizeof(hash));
    return hex;
}

std::string hashPassword(const std::string& password) {
    std::vector<uint8_t> salt(SALT_BYTES);
    if (!fillRandomBytes(salt.data(), SALT_BYTES)) {
        return "";
    }
    std::string saltHex = bytesToHex(salt.data(), SALT_BYTES);
    std::string hashHex = computeArgon2idHex(password, salt);
    return "argon2id$" + saltHex + "$" + hashHex;
}

bool verifyPassword(const std::string& password, const std::string& storedHash) {
    std::vector<std::string> parts = splitLine(storedHash, '$');
    if (parts.size() != 3 || parts[0] != "argon2id") {
        return false;
    }
    std::vector<uint8_t> salt;
    if (!hexToBytes(parts[1], salt) || salt.size() != SALT_BYTES) {
        return false;
    }
    std::string candidateHex = computeArgon2idHex(password, salt);
    return constantTimeEquals(candidateHex, parts[2]);
}

bool verifyPasswordOrDummy(const std::string& password, const std::string& storedHash, bool userExists) {
    if (!userExists) {
        verifyPassword(password, DUMMY_ARGON2_HASH);
        return false;
    }
    return verifyPassword(password, storedHash);
}

// ============================================================
// In-memory login rate limiter (per email & per client IP)
// ============================================================
static void purgeOldRateLimitEntries(std::unordered_map<std::string, RateLimitEntry>& map, long long now) {
    for (auto it = map.begin(); it != map.end(); ) {
        if (now - it->second.windowStart >= RATE_LIMIT_WINDOW_SECONDS) {
            it = map.erase(it);
        } else {
            ++it;
        }
    }
    // Hard safety cap so the map cannot grow unbounded under distributed sprays
    if (map.size() > RATE_LIMIT_MAX_ENTRIES) {
        size_t toRemove = map.size() - RATE_LIMIT_MAX_ENTRIES;
        for (auto it = map.begin(); it != map.end() && toRemove > 0; ) {
            it = map.erase(it);
            toRemove--;
        }
    }
}

static bool isKeyRateLimited(const std::unordered_map<std::string, RateLimitEntry>& map, const std::string& key, long long now, long long& outRetryAfter) {
    auto it = map.find(key);
    if (it == map.end()) return false;
    long long elapsed = now - it->second.windowStart;
    if (elapsed >= RATE_LIMIT_WINDOW_SECONDS) return false;
    if (it->second.failures >= RATE_LIMIT_MAX_ATTEMPTS) {
        long long remaining = RATE_LIMIT_WINDOW_SECONDS - elapsed;
        if (remaining < 1) remaining = 1;
        if (remaining > outRetryAfter) outRetryAfter = remaining;
        return true;
    }
    return false;
}

static void bumpKeyFailure(std::unordered_map<std::string, RateLimitEntry>& map, const std::string& key, long long now) {
    auto it = map.find(key);
    if (it == map.end() || now - it->second.windowStart >= RATE_LIMIT_WINDOW_SECONDS) {
        map[key] = RateLimitEntry{1, now};
    } else {
        it->second.failures++;
    }
}

bool checkLoginRateLimit(AppState& state, const std::string& emailLower, const std::string& clientIp, long long& outRetryAfter) {
    std::lock_guard<std::mutex> lock(state.rateLimitMutex);
    long long now = getCurrentUnixTime();
    purgeOldRateLimitEntries(state.loginAttempts, now);

    outRetryAfter = 0;
    bool emailBlocked = !emailLower.empty() && isKeyRateLimited(state.loginAttempts, "email:" + emailLower, now, outRetryAfter);
    bool ipBlocked = !clientIp.empty() && isKeyRateLimited(state.loginAttempts, "ip:" + clientIp, now, outRetryAfter);
    return emailBlocked || ipBlocked;
}

void recordLoginFailure(AppState& state, const std::string& emailLower, const std::string& clientIp) {
    std::lock_guard<std::mutex> lock(state.rateLimitMutex);
    long long now = getCurrentUnixTime();
    purgeOldRateLimitEntries(state.loginAttempts, now);
    if (!emailLower.empty()) bumpKeyFailure(state.loginAttempts, "email:" + emailLower, now);
    if (!clientIp.empty()) bumpKeyFailure(state.loginAttempts, "ip:" + clientIp, now);
}

void resetLoginRateLimit(AppState& state, const std::string& emailLower, const std::string& clientIp) {
    std::lock_guard<std::mutex> lock(state.rateLimitMutex);
    if (!emailLower.empty()) state.loginAttempts.erase("email:" + emailLower);
    if (!clientIp.empty()) state.loginAttempts.erase("ip:" + clientIp);
}

// ============================================================
// User lookup & session helpers (caller holds state.dataMutex)
// ============================================================
int generateNextUserId(const AppState& state) {
    int maxId = 0;
    for (size_t i = 0; i < state.users.size(); i++) {
        if (state.users[i].id > maxId) maxId = state.users[i].id;
    }
    return maxId + 1;
}

int findUserIndexById(const AppState& state, int userId) {
    for (size_t i = 0; i < state.users.size(); i++) {
        if (state.users[i].id == userId) return static_cast<int>(i);
    }
    return -1;
}

int findUserIndexByEmail(const AppState& state, const std::string& emailLower) {
    for (size_t i = 0; i < state.users.size(); i++) {
        if (state.users[i].email == emailLower) return static_cast<int>(i);
    }
    return -1;
}

void cleanupExpiredSessions(AppState& state) {
    long long now = getCurrentUnixTime();
    std::vector<Session> active;
    active.reserve(state.sessions.size());
    for (size_t i = 0; i < state.sessions.size(); i++) {
        if (state.sessions[i].expiresAt > now) {
            active.push_back(state.sessions[i]);
        }
    }
    state.sessions.swap(active);
}

std::string createSession(AppState& state, int userId, bool rememberMe) {
    cleanupExpiredSessions(state);
    std::string token = generateRandomHex(32); // 256-bit random token -> 64 hex chars
    if (token.empty()) return "";

    Session s;
    s.tokenHash = blake2bHex(token);
    s.userId = userId;
    s.expiresAt = getCurrentUnixTime() + (rememberMe ? SESSION_TTL_REMEMBER : SESSION_TTL_STANDARD);
    state.sessions.push_back(s);
    saveSessions(state);
    return token;
}

bool destroySession(AppState& state, const std::string& rawToken) {
    if (rawToken.empty() || rawToken.length() != 64) return false;
    std::string targetHash = blake2bHex(rawToken);
    for (size_t i = 0; i < state.sessions.size(); i++) {
        if (constantTimeEquals(state.sessions[i].tokenHash, targetHash)) {
            state.sessions.erase(state.sessions.begin() + static_cast<long>(i));
            saveSessions(state);
            return true;
        }
    }
    return false;
}

void destroyAllUserSessions(AppState& state, int userId) {
    std::vector<Session> kept;
    kept.reserve(state.sessions.size());
    bool changed = false;
    for (size_t i = 0; i < state.sessions.size(); i++) {
        if (state.sessions[i].userId != userId) {
            kept.push_back(state.sessions[i]);
        } else {
            changed = true;
        }
    }
    if (changed) {
        state.sessions.swap(kept);
        saveSessions(state);
    }
}

void destroyOtherUserSessions(AppState& state, int userId, const std::string& keepRawToken) {
    std::string keepHash = (keepRawToken.length() == 64) ? blake2bHex(keepRawToken) : "";
    std::vector<Session> kept;
    kept.reserve(state.sessions.size());
    bool changed = false;
    for (size_t i = 0; i < state.sessions.size(); i++) {
        const Session& s = state.sessions[i];
        if (s.userId == userId && (keepHash.empty() || !constantTimeEquals(s.tokenHash, keepHash))) {
            changed = true;
        } else {
            kept.push_back(s);
        }
    }
    if (changed) {
        state.sessions.swap(kept);
        saveSessions(state);
    }
}

int getAuthenticatedUserId(AppState& state, const std::string& rawToken) {
    if (rawToken.empty() || rawToken.length() != 64) return -1;
    std::string targetHash = blake2bHex(rawToken);
    long long now = getCurrentUnixTime();
    for (size_t i = 0; i < state.sessions.size(); i++) {
        if (constantTimeEquals(state.sessions[i].tokenHash, targetHash)) {
            if (state.sessions[i].expiresAt <= now) {
                state.sessions.erase(state.sessions.begin() + static_cast<long>(i));
                saveSessions(state);
                return -1;
            }
            if (findUserIndexById(state, state.sessions[i].userId) < 0) {
                return -1;
            }
            return state.sessions[i].userId;
        }
    }
    return -1;
}

bool validateRegistrationFields(
    const std::string& name,
    const std::string& email,
    const std::string& password,
    std::string& outCleanName,
    std::string& outCleanEmail,
    std::string& outError,
    int& outHttpStatus
) {
    outCleanName = sanitizeField(name);
    if (outCleanName.empty() || utf8Length(outCleanName) > 80) {
        outError = "Please enter your full name (1–80 characters).";
        outHttpStatus = 400;
        return false;
    }
    if (!isValidEmail(email)) {
        outError = "Please enter a valid email address.";
        outHttpStatus = 400;
        return false;
    }
    outCleanEmail = toLower(trim(email));
    if (password.length() < 8 || password.length() > 128) {
        outError = "Password must be at least 8 characters long.";
        outHttpStatus = 400;
        return false;
    }
    return true;
}

bool insertUserWithHash(
    AppState& state,
    const std::string& cleanName,
    const std::string& cleanEmail,
    const std::string& pwHash,
    User& outUser,
    std::string& outError,
    int& outHttpStatus
) {
    if (findUserIndexByEmail(state, cleanEmail) != -1) {
        outError = "An account with this email already exists.";
        outHttpStatus = 409;
        return false;
    }

    User u;
    u.id = generateNextUserId(state);
    u.name = cleanName;
    u.email = cleanEmail;
    u.passwordHash = pwHash;
    u.dateFormat = "MMM DD, YYYY";

    state.users.push_back(u);
    if (!saveUsers(state)) {
        state.users.pop_back();
        outError = "Failed to persist new account.";
        outHttpStatus = 500;
        return false;
    }

    outUser = u;
    outHttpStatus = 201;
    return true;
}

bool updateUserProfile(
    AppState& state,
    int userId,
    const std::string& name,
    const std::string& email,
    const std::string& dateFormat,
    User& outUser,
    std::string& outError,
    int& outHttpStatus
) {
    int idx = findUserIndexById(state, userId);
    if (idx < 0) {
        outError = "User not found.";
        outHttpStatus = 404;
        return false;
    }

    std::string cleanName = sanitizeField(name);
    if (cleanName.empty() || utf8Length(cleanName) > 80) {
        outError = "Full name must be between 1 and 80 characters.";
        outHttpStatus = 400;
        return false;
    }
    if (!isValidEmail(email)) {
        outError = "Please enter a valid email address.";
        outHttpStatus = 400;
        return false;
    }
    std::string cleanEmail = toLower(trim(email));
    std::string cleanFmt = trim(dateFormat);
    if (!cleanFmt.empty() && !isValidDateFormat(cleanFmt)) {
        outError = "Unsupported date format.";
        outHttpStatus = 400;
        return false;
    }

    int emailOwner = findUserIndexByEmail(state, cleanEmail);
    if (emailOwner != -1 && state.users[emailOwner].id != userId) {
        outError = "That email address is already used by another account.";
        outHttpStatus = 409;
        return false;
    }

    User backup = state.users[idx];
    state.users[idx].name = cleanName;
    state.users[idx].email = cleanEmail;
    if (!cleanFmt.empty()) {
        state.users[idx].dateFormat = cleanFmt;
    }

    if (!saveUsers(state)) {
        state.users[idx] = backup;
        outError = "Failed to save profile changes.";
        outHttpStatus = 500;
        return false;
    }

    outUser = state.users[idx];
    outHttpStatus = 200;
    return true;
}

bool replaceUserPasswordIfUnchanged(
    AppState& state,
    int userId,
    const std::string& expectedOldHash,
    const std::string& newHash,
    const std::string& keepRawToken,
    std::string& outError,
    int& outHttpStatus
) {
    int idx = findUserIndexById(state, userId);
    if (idx < 0) {
        outError = "User not found.";
        outHttpStatus = 404;
        return false;
    }
    if (!constantTimeEquals(state.users[idx].passwordHash, expectedOldHash)) {
        outError = "Password was changed concurrently. Please try again.";
        outHttpStatus = 409;
        return false;
    }

    std::string oldHash = state.users[idx].passwordHash;
    state.users[idx].passwordHash = newHash;
    if (!saveUsers(state)) {
        state.users[idx].passwordHash = oldHash;
        outError = "Failed to save updated password.";
        outHttpStatus = 500;
        return false;
    }

    destroyOtherUserSessions(state, userId, keepRawToken);
    outHttpStatus = 200;
    return true;
}

bool deleteUserAccount(
    AppState& state,
    int userId,
    std::string& outError
) {
    int idx = findUserIndexById(state, userId);
    if (idx < 0) {
        outError = "User not found.";
        return false;
    }

    std::vector<User> oldUsers = state.users;
    std::vector<Transaction> oldTxns = state.transactions;
    std::vector<BudgetRecord> oldBudgets = state.budgets;

    state.users.erase(state.users.begin() + idx);

    std::vector<Transaction> keptTxns;
    keptTxns.reserve(state.transactions.size());
    for (size_t i = 0; i < state.transactions.size(); i++) {
        if (state.transactions[i].userId != userId) keptTxns.push_back(state.transactions[i]);
    }
    state.transactions.swap(keptTxns);

    std::vector<BudgetRecord> keptBudgets;
    keptBudgets.reserve(state.budgets.size());
    for (size_t i = 0; i < state.budgets.size(); i++) {
        if (state.budgets[i].userId != userId) keptBudgets.push_back(state.budgets[i]);
    }
    state.budgets.swap(keptBudgets);

    if (!saveUsers(state) || !saveTransactions(state) || !saveBudgets(state)) {
        state.users.swap(oldUsers);
        state.transactions.swap(oldTxns);
        state.budgets.swap(oldBudgets);
        outError = "Failed to delete account data cleanly.";
        return false;
    }

    destroyAllUserSessions(state, userId);
    return true;
}
