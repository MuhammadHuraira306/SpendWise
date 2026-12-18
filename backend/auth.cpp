#include "auth.h"
#include "helpers.h"
#include "storage.h"
#include "monocypher.h"

#include <cstdint>
#include <vector>

static const uint32_t ARGON2_BLOCKS = 16384; // 16 MiB work area (balanced for desktop & student laptops)
static const uint32_t ARGON2_PASSES = 3;
static const uint32_t ARGON2_LANES  = 1;
static const size_t   SALT_BYTES    = 16;
static const size_t   HASH_BYTES    = 32;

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

// Produces: "argon2id$<salt_hex>$<hash_hex>"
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
    s.token = token;
    s.userId = userId;
    s.expiresAt = getCurrentUnixTime() + (rememberMe ? SESSION_TTL_REMEMBER : SESSION_TTL_STANDARD);
    state.sessions.push_back(s);
    return token;
}

bool destroySession(AppState& state, const std::string& token) {
    if (token.empty()) return false;
    for (size_t i = 0; i < state.sessions.size(); i++) {
        if (constantTimeEquals(state.sessions[i].token, token)) {
            state.sessions.erase(state.sessions.begin() + static_cast<long>(i));
            return true;
        }
    }
    return false;
}

void destroyAllUserSessions(AppState& state, int userId) {
    std::vector<Session> kept;
    kept.reserve(state.sessions.size());
    for (size_t i = 0; i < state.sessions.size(); i++) {
        if (state.sessions[i].userId != userId) {
            kept.push_back(state.sessions[i]);
        }
    }
    state.sessions.swap(kept);
}

int getAuthenticatedUserId(AppState& state, const std::string& token) {
    if (token.empty() || token.length() != 64) return -1;
    long long now = getCurrentUnixTime();
    for (size_t i = 0; i < state.sessions.size(); i++) {
        if (constantTimeEquals(state.sessions[i].token, token)) {
            if (state.sessions[i].expiresAt <= now) {
                state.sessions.erase(state.sessions.begin() + static_cast<long>(i));
                return -1;
            }
            // Confirm user still exists
            if (findUserIndexById(state, state.sessions[i].userId) < 0) {
                return -1;
            }
            return state.sessions[i].userId;
        }
    }
    return -1;
}

bool registerUser(
    AppState& state,
    const std::string& name,
    const std::string& email,
    const std::string& password,
    User& outUser,
    std::string& outError,
    int& outHttpStatus
) {
    std::string cleanName = sanitizeField(name);
    std::string cleanEmail = toLower(trim(email));

    if (cleanName.empty() || cleanName.length() > 80) {
        outError = "Please enter your full name (1–80 characters).";
        outHttpStatus = 400;
        return false;
    }
    if (!isValidEmail(cleanEmail)) {
        outError = "Please enter a valid email address.";
        outHttpStatus = 400;
        return false;
    }
    if (password.length() < 8 || password.length() > 128) {
        outError = "Password must be at least 8 characters long.";
        outHttpStatus = 400;
        return false;
    }
    if (findUserIndexByEmail(state, cleanEmail) != -1) {
        outError = "An account with this email already exists.";
        outHttpStatus = 409;
        return false;
    }

    std::string pwHash = hashPassword(password);
    if (pwHash.empty()) {
        outError = "Failed to secure password. Please try again.";
        outHttpStatus = 500;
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

bool loginUser(
    AppState& state,
    const std::string& email,
    const std::string& password,
    bool rememberMe,
    User& outUser,
    std::string& outToken,
    std::string& outError
) {
    std::string cleanEmail = toLower(trim(email));
    int idx = findUserIndexByEmail(state, cleanEmail);
    if (idx < 0 || !verifyPassword(password, state.users[idx].passwordHash)) {
        outError = "Invalid email or password.";
        return false;
    }

    std::string token = createSession(state, state.users[idx].id, rememberMe);
    if (token.empty()) {
        outError = "Could not create session.";
        return false;
    }

    outUser = state.users[idx];
    outToken = token;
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
    std::string cleanEmail = toLower(trim(email));
    std::string cleanFmt = trim(dateFormat);

    if (cleanName.empty() || cleanName.length() > 80) {
        outError = "Full name must be between 1 and 80 characters.";
        outHttpStatus = 400;
        return false;
    }
    if (!isValidEmail(cleanEmail)) {
        outError = "Please enter a valid email address.";
        outHttpStatus = 400;
        return false;
    }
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

bool changeUserPassword(
    AppState& state,
    int userId,
    const std::string& currentPassword,
    const std::string& newPassword,
    std::string& outError,
    int& outHttpStatus
) {
    int idx = findUserIndexById(state, userId);
    if (idx < 0) {
        outError = "User not found.";
        outHttpStatus = 404;
        return false;
    }
    if (!verifyPassword(currentPassword, state.users[idx].passwordHash)) {
        outError = "Current password is incorrect.";
        outHttpStatus = 401;
        return false;
    }
    if (newPassword.length() < 8 || newPassword.length() > 128) {
        outError = "New password must be at least 8 characters long.";
        outHttpStatus = 400;
        return false;
    }

    std::string newHash = hashPassword(newPassword);
    if (newHash.empty()) {
        outError = "Failed to secure new password.";
        outHttpStatus = 500;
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
