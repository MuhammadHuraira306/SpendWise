#ifndef SPENDWISE_AUTH_H
#define SPENDWISE_AUTH_H

#include "structures.h"
#include <string>

// Password hashing (Monocypher Argon2id, random 16-byte salt)
std::string hashPassword(const std::string& password);
bool verifyPassword(const std::string& password, const std::string& storedHash);
bool verifyPasswordOrDummy(const std::string& password, const std::string& storedHash, bool userExists);

// Login rate limiting (manages state.rateLimitMutex internally)
bool checkLoginRateLimit(AppState& state, const std::string& emailLower, const std::string& clientIp, long long& outRetryAfter);
void recordLoginFailure(AppState& state, const std::string& emailLower, const std::string& clientIp);
void resetLoginRateLimit(AppState& state, const std::string& emailLower, const std::string& clientIp);

// User lookup & ID generation (caller holds state.dataMutex)
int generateNextUserId(const AppState& state);
int findUserIndexById(const AppState& state, int userId);
int findUserIndexByEmail(const AppState& state, const std::string& emailLower);

// Session helpers (caller holds state.dataMutex; stores BLAKE2b token hash in sessions.txt)
void cleanupExpiredSessions(AppState& state);
std::string createSession(AppState& state, int userId, bool rememberMe);
bool destroySession(AppState& state, const std::string& rawToken);
void destroyAllUserSessions(AppState& state, int userId);
void destroyOtherUserSessions(AppState& state, int userId, const std::string& keepRawToken);
int getAuthenticatedUserId(AppState& state, const std::string& rawToken);

// Validation helpers (safe to call outside lock)
bool validateRegistrationFields(
    const std::string& name,
    const std::string& email,
    const std::string& password,
    std::string& outCleanName,
    std::string& outCleanEmail,
    std::string& outError,
    int& outHttpStatus
);

// Account operations (caller holds state.dataMutex; password hashing/verifying done outside)
bool insertUserWithHash(
    AppState& state,
    const std::string& cleanName,
    const std::string& cleanEmail,
    const std::string& pwHash,
    User& outUser,
    std::string& outError,
    int& outHttpStatus
);

bool updateUserProfile(
    AppState& state,
    int userId,
    const std::string& name,
    const std::string& email,
    const std::string& dateFormat,
    User& outUser,
    std::string& outError,
    int& outHttpStatus
);

bool replaceUserPasswordIfUnchanged(
    AppState& state,
    int userId,
    const std::string& expectedOldHash,
    const std::string& newHash,
    const std::string& keepRawToken,
    std::string& outError,
    int& outHttpStatus
);

bool deleteUserAccount(
    AppState& state,
    int userId,
    std::string& outError
);

#endif // SPENDWISE_AUTH_H
