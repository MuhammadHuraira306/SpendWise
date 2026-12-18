#ifndef SPENDWISE_AUTH_H
#define SPENDWISE_AUTH_H

#include "structures.h"
#include <string>

// Password hashing (Monocypher Argon2id, random 16-byte salt)
std::string hashPassword(const std::string& password);
bool verifyPassword(const std::string& password, const std::string& storedHash);

// User lookup & ID generation (caller holds state.dataMutex)
int generateNextUserId(const AppState& state);
int findUserIndexById(const AppState& state, int userId);
int findUserIndexByEmail(const AppState& state, const std::string& emailLower);

// Session helpers (caller holds state.dataMutex)
void cleanupExpiredSessions(AppState& state);
std::string createSession(AppState& state, int userId, bool rememberMe);
bool destroySession(AppState& state, const std::string& token);
void destroyAllUserSessions(AppState& state, int userId);
int getAuthenticatedUserId(AppState& state, const std::string& token);

// Account operations (caller holds state.dataMutex)
bool registerUser(
    AppState& state,
    const std::string& name,
    const std::string& email,
    const std::string& password,
    User& outUser,
    std::string& outError,
    int& outHttpStatus
);

bool loginUser(
    AppState& state,
    const std::string& email,
    const std::string& password,
    bool rememberMe,
    User& outUser,
    std::string& outToken,
    std::string& outError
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

bool changeUserPassword(
    AppState& state,
    int userId,
    const std::string& currentPassword,
    const std::string& newPassword,
    std::string& outError,
    int& outHttpStatus
);

bool deleteUserAccount(
    AppState& state,
    int userId,
    std::string& outError
);

#endif // SPENDWISE_AUTH_H
