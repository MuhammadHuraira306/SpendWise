#include "api.h"
#include "auth.h"
#include "budgets.h"
#include "calculations.h"
#include "helpers.h"
#include "predictions.h"
#include "transactions.h"
#include "json.hpp"

#include <cstdlib>
#include <iomanip>
#include <sstream>
#include <string>
#include <vector>

using json = nlohmann::json;

static void sendJson(httplib::Response& res, int status, const json& body) {
    res.status = status;
    res.set_header("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.set_header("Pragma", "no-cache");
    res.set_content(body.dump(), "application/json; charset=utf-8");
}

static void sendError(httplib::Response& res, int status, const std::string& message) {
    sendJson(res, status, json{{"error", message}});
}

static bool isHttpsRequest(const httplib::Request& req) {
    if (req.has_header("X-Forwarded-Proto")) {
        std::string proto = toLower(trim(req.get_header_value("X-Forwarded-Proto")));
        if (proto.find("https") != std::string::npos) return true;
    }
    if (req.has_header("Origin")) {
        std::string origin = toLower(trim(req.get_header_value("Origin")));
        if (origin.rfind("https://", 0) == 0) return true;
    }
    if (req.has_header("Referer")) {
        std::string ref = toLower(trim(req.get_header_value("Referer")));
        if (ref.rfind("https://", 0) == 0) return true;
    }
    return false;
}

static std::string extractSessionToken(const httplib::Request& req) {
    if (req.has_header("Cookie")) {
        std::string cookieHeader = req.get_header_value("Cookie");
        std::vector<std::string> parts = splitLine(cookieHeader, ';');
        std::string prefix = std::string(SESSION_COOKIE_NAME) + "=";
        for (size_t i = 0; i < parts.size(); i++) {
            std::string item = trim(parts[i]);
            if (item.rfind(prefix, 0) == 0) {
                std::string tok = item.substr(prefix.length());
                if (!tok.empty()) return tok;
            }
        }
    }
    if (req.has_header("Authorization")) {
        std::string auth = trim(req.get_header_value("Authorization"));
        if (auth.size() > 7 && toLower(auth.substr(0, 7)) == "bearer ") {
            return trim(auth.substr(7));
        }
    }
    return "";
}

static void setSessionCookie(const httplib::Request& req, httplib::Response& res, const std::string& token, bool rememberMe) {
    long long maxAge = rememberMe ? SESSION_TTL_REMEMBER : SESSION_TTL_STANDARD;
    std::string attrs = isHttpsRequest(req)
                            ? "; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age="
                            : "; Path=/; HttpOnly; SameSite=Lax; Max-Age=";
    std::string cookie = std::string(SESSION_COOKIE_NAME) + "=" + token + attrs + std::to_string(maxAge);
    res.set_header("Set-Cookie", cookie);
}

static void clearSessionCookie(const httplib::Request& req, httplib::Response& res) {
    std::string attrs = isHttpsRequest(req)
                            ? "=; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=0"
                            : "=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0";
    std::string cookie = std::string(SESSION_COOKIE_NAME) + attrs;
    res.set_header("Set-Cookie", cookie);
}

static bool hasCookieAuthOnly(const httplib::Request& req) {
    bool hasCookie = false;
    if (req.has_header("Cookie")) {
        std::string cookieHeader = req.get_header_value("Cookie");
        std::vector<std::string> parts = splitLine(cookieHeader, ';');
        std::string prefix = std::string(SESSION_COOKIE_NAME) + "=";
        for (size_t i = 0; i < parts.size(); i++) {
            std::string item = trim(parts[i]);
            if (item.rfind(prefix, 0) == 0 && item.length() > prefix.length()) {
                hasCookie = true;
                break;
            }
        }
    }
    bool hasBearer = false;
    if (req.has_header("Authorization")) {
        std::string auth = trim(req.get_header_value("Authorization"));
        if (auth.size() > 7 && toLower(auth.substr(0, 7)) == "bearer ") {
            hasBearer = true;
        }
    }
    return hasCookie && !hasBearer;
}

static std::string extractUrlHost(const std::string& url) {
    std::string u = toLower(trim(url));
    size_t schemePos = u.find("://");
    if (schemePos == std::string::npos) return "";
    std::string rest = u.substr(schemePos + 3);
    size_t slashPos = rest.find('/');
    if (slashPos != std::string::npos) rest = rest.substr(0, slashPos);
    size_t queryPos = rest.find('?');
    if (queryPos != std::string::npos) rest = rest.substr(0, queryPos);
    return rest;
}

static std::string getExpectedHost(const httplib::Request& req) {
    std::string expectedHost = req.has_header("X-Forwarded-Host")
                                   ? toLower(trim(req.get_header_value("X-Forwarded-Host")))
                                   : (req.has_header("Host") ? toLower(trim(req.get_header_value("Host"))) : "");
    size_t commaPos = expectedHost.find(',');
    if (commaPos != std::string::npos) expectedHost = trim(expectedHost.substr(0, commaPos));
    return expectedHost;
}

static bool passesCsrfChecks(const httplib::Request& req, httplib::Response& res) {
    if (req.method == "GET" || req.method == "HEAD" || req.method == "OPTIONS") {
        return true;
    }

    // Enforce X-Requested-With: SpendWise on every non-GET authenticated API request
    if (!req.has_header("X-Requested-With") || trim(req.get_header_value("X-Requested-With")) != "SpendWise") {
        sendError(res, 403, "Missing or invalid X-Requested-With header.");
        return false;
    }

    // For cookie-authenticated mutations, require Origin or Referer and verify same host
    if (hasCookieAuthOnly(req)) {
        bool hasOrigin = req.has_header("Origin") && !trim(req.get_header_value("Origin")).empty();
        bool hasReferer = req.has_header("Referer") && !trim(req.get_header_value("Referer")).empty();
        if (!hasOrigin && !hasReferer) {
            sendError(res, 403, "Cross-site request rejected: missing Origin/Referer header.");
            return false;
        }
        std::string expectedHost = getExpectedHost(req);
        if (hasOrigin) {
            std::string originHost = extractUrlHost(req.get_header_value("Origin"));
            if (originHost.empty() || (!expectedHost.empty() && originHost != expectedHost)) {
                sendError(res, 403, "Cross-origin request rejected.");
                return false;
            }
        } else {
            std::string refHost = extractUrlHost(req.get_header_value("Referer"));
            if (refHost.empty() || (!expectedHost.empty() && refHost != expectedHost)) {
                sendError(res, 403, "Cross-origin request rejected.");
                return false;
            }
        }
    }

    return true;
}

// Authenticates using validated server-side session token (cookie or Bearer header). Caller holds state.dataMutex.
static int requireAuth(const httplib::Request& req, httplib::Response& res, AppState& state) {
    if (!passesCsrfChecks(req, res)) {
        return -1;
    }
    std::string token = extractSessionToken(req);
    int userId = getAuthenticatedUserId(state, token);
    if (userId < 0) {
        sendError(res, 401, "Authentication required. Please log in.");
        return -1;
    }
    return userId;
}

static bool parseJsonBody(const httplib::Request& req, httplib::Response& res, json& outJson) {
    if (req.body.empty()) {
        outJson = json::object();
        return true;
    }
    try {
        outJson = json::parse(req.body);
        if (!outJson.is_object()) {
            sendError(res, 400, "JSON request body must be an object.");
            return false;
        }
        return true;
    } catch (...) {
        sendError(res, 400, "Invalid JSON request body.");
        return false;
    }
}

static json userToJson(const User& u) {
    return json{
        {"id", u.id},
        {"name", u.name},
        {"email", u.email},
        {"dateFormat", u.dateFormat},
        {"currency", "PKR"}
    };
}

static json transactionToJson(const Transaction& t) {
    return json{
        {"id", t.id},
        {"type", t.type == INCOME ? "income" : "expense"},
        {"typeLabel", getTypeName(t.type)},
        {"amount", paisaToRupees(t.amount)},
        {"categoryIndex", t.category},
        {"category", getCategoryName(t.category)},
        {"date", t.date},
        {"description", t.description}
    };
}

static json warningsToJson(const std::vector<TransactionWarning>& warnings) {
    json arr = json::array();
    for (size_t i = 0; i < warnings.size(); i++) {
        arr.push_back(json{
            {"level", warnings[i].level},
            {"message", warnings[i].message}
        });
    }
    return arr;
}

static json monthTotalToJson(const MonthTotal& m) {
    json byCat = json::array();
    for (int c = 0; c < NUM_CATEGORIES; c++) {
        byCat.push_back(paisaToRupees(m.byCategory[c]));
    }
    return json{
        {"month", m.month},
        {"totalExpenses", paisaToRupees(m.total)},
        {"totalIncome", paisaToRupees(m.totalIncome)},
        {"byCategory", byCat}
    };
}

// Totals (totalSpent, utilizationPercent, remaining) only include budgeted categories (limit > 0).
// Spending in unbudgeted categories is reported separately in "unbudgetedSpent".
static json buildBudgetsPayload(const AppState& state, int userId, const std::string& monthKey, bool fallbackMonth = false) {
    std::vector<BudgetAlert> alerts = computeBudgetStatuses(state, userId, monthKey);
    long long totalLimit = 0;
    long long budgetedSpent = 0;
    long long unbudgetedSpent = 0;
    json cats = json::array();
    int alertCount = 0;

    for (size_t i = 0; i < alerts.size(); i++) {
        const BudgetAlert& a = alerts[i];
        if (a.limit > 0) {
            totalLimit += a.limit;
            budgetedSpent += a.spent;
        } else {
            unbudgetedSpent += a.spent;
        }
        if (a.level == "warning" || a.level == "exceeded") alertCount++;

        cats.push_back(json{
            {"index", a.category},
            {"name", CATEGORY_NAMES[a.category]},
            {"limit", paisaToRupees(a.limit)},
            {"spent", paisaToRupees(a.spent)},
            {"remaining", paisaToRupees(a.remaining)},
            {"percentUsed", roundToCents(a.percentUsed)},
            {"status", a.level},
            {"message", a.message}
        });
    }

    long long remaining = totalLimit - budgetedSpent;
    double pct = (totalLimit > 0)
        ? roundToCents((static_cast<double>(budgetedSpent) / static_cast<double>(totalLimit)) * 100.0)
        : 0.0;

    return json{
        {"month", monthKey},
        {"fallbackMonth", fallbackMonth},
        {"totalLimit", paisaToRupees(totalLimit)},
        {"totalSpent", paisaToRupees(budgetedSpent)},
        {"unbudgetedSpent", paisaToRupees(unbudgetedSpent)},
        {"remaining", paisaToRupees(remaining)},
        {"utilizationPercent", pct},
        {"alertCount", alertCount},
        {"categories", cats}
    };
}

// Defaults to the current calendar month; if it has no data, falls back to the latest month with data.
static std::string resolveDefaultMonth(const AppState& state, int userId, bool& outFallback) {
    outFallback = false;
    std::string currentMonth = getCurrentMonthKey();
    std::vector<Transaction> userTxns = getUserTransactions(state, userId);
    if (userTxns.empty()) {
        return currentMonth;
    }

    std::vector<MonthTotal> months;
    buildMonthlyTotals(userTxns, months, false);
    bubbleSortMonths(months);
    for (size_t i = 0; i < months.size(); i++) {
        if (months[i].month == currentMonth) {
            return currentMonth;
        }
    }

    if (!months.empty()) {
        outFallback = true;
        return months.back().month;
    }
    return currentMonth;
}

// Consistent range mapping for /api/dashboard and /api/analytics/monthly (0 means "all")
static int resolveRangeMonths(const std::string& rawRange) {
    std::string range = toLower(trim(rawRange));
    if (range == "3m") return 3;
    if (range == "12m") return 12;
    if (range == "all") return 0;
    return 6; // default and unknown values -> 6m
}

static std::string getQueryParam(const httplib::Request& req, const std::string& key, const std::string& fallback = "") {
    if (req.has_param(key)) return req.get_param_value(key);
    return fallback;
}

static std::vector<Transaction> filterByPeriod(
    const AppState& state,
    int userId,
    const std::string& period,
    std::string& outResolvedPeriod,
    bool& outFallback
) {
    outFallback = false;
    std::vector<Transaction> all = getUserTransactions(state, userId);
    std::string p = toLower(trim(period));

    if (p == "all") {
        outResolvedPeriod = "all";
        return all;
    }

    if (p == "last3") {
        std::vector<MonthTotal> months;
        buildMonthlyTotals(all, months, false);
        bubbleSortMonths(months);
        outResolvedPeriod = "last3";
        if (months.size() <= 3) return all;
        std::string startMonth = months[months.size() - 3].month;
        std::vector<Transaction> subset;
        for (size_t i = 0; i < all.size(); i++) {
            if (getMonthKey(all[i].date) >= startMonth) subset.push_back(all[i]);
        }
        return subset;
    }

    if (isValidMonthKey(period)) {
        outResolvedPeriod = period;
        return getUserTransactionsForMonth(state, userId, period);
    }

    std::string defMonth = resolveDefaultMonth(state, userId, outFallback);
    outResolvedPeriod = defMonth;
    return getUserTransactionsForMonth(state, userId, defMonth);
}

static bool extractJsonString(const json& body, const std::string& key, std::string& outVal, const std::string& fallback = "") {
    if (!body.contains(key)) {
        outVal = fallback;
        return true;
    }
    const json& v = body[key];
    if (!v.is_string()) return false;
    outVal = v.get<std::string>();
    return true;
}

static bool extractJsonBool(const json& body, const std::string& key, bool& outVal, bool fallback = false) {
    if (!body.contains(key)) {
        outVal = fallback;
        return true;
    }
    const json& v = body[key];
    if (!v.is_boolean()) return false;
    outVal = v.get<bool>();
    return true;
}

static bool extractJsonAmount(const json& body, const std::string& key, double& outVal) {
    if (!body.contains(key)) return false;
    const json& v = body[key];
    if (v.is_number()) {
        outVal = v.get<double>();
        return true;
    }
    if (v.is_string()) {
        return parseStrictDouble(v.get<std::string>(), outVal);
    }
    return false;
}

static int extractJsonCategory(const json& body) {
    if (!body.contains("category")) return -1;
    const json& v = body["category"];
    if (v.is_number_integer()) {
        int idx = v.get<int>();
        return (idx >= 0 && idx < NUM_CATEGORIES) ? idx : -1;
    }
    if (v.is_string()) {
        return parseCategoryParam(v.get<std::string>());
    }
    return -1;
}

static std::string getClientIp(const httplib::Request& req) {
    if (!req.remote_addr.empty()) return req.remote_addr;
    return "unknown";
}

void registerApiRoutes(httplib::Server& server, AppState& state) {
    // Health check (never acquires dataMutex)
    server.Get("/api/health", [](const httplib::Request&, httplib::Response& res) {
        sendJson(res, 200, json{{"status", "ok"}, {"service", "SpendWise C++ Backend"}});
    });

    // POST /api/auth/register (Argon2 hashing performed outside dataMutex)
    server.Post("/api/auth/register", [&state](const httplib::Request& req, httplib::Response& res) {
        json body;
        if (!parseJsonBody(req, res, body)) return;

        std::string name, email, password;
        bool rememberMe = false;
        if (!extractJsonString(body, "name", name) ||
            !extractJsonString(body, "email", email) ||
            !extractJsonString(body, "password", password) ||
            !extractJsonBool(body, "rememberMe", rememberMe, false)) {
            sendError(res, 400, "Invalid registration fields.");
            return;
        }

        std::string cleanName, cleanEmail, err;
        int status = 400;
        if (!validateRegistrationFields(name, email, password, cleanName, cleanEmail, err, status)) {
            sendError(res, status, err);
            return;
        }

        {
            std::lock_guard<std::mutex> lock(state.dataMutex);
            if (findUserIndexByEmail(state, cleanEmail) != -1) {
                sendError(res, 409, "An account with this email already exists.");
                return;
            }
        }

        std::string pwHash = hashPassword(password);
        if (pwHash.empty()) {
            sendError(res, 500, "Failed to secure password. Please try again.");
            return;
        }

        User created;
        std::string token;
        {
            std::lock_guard<std::mutex> lock(state.dataMutex);
            if (!insertUserWithHash(state, cleanName, cleanEmail, pwHash, created, err, status)) {
                sendError(res, status, err);
                return;
            }
            token = createSession(state, created.id, rememberMe);
        }

        if (!token.empty()) {
            setSessionCookie(req, res, token, rememberMe);
        }
        sendJson(res, 201, json{{"user", userToJson(created)}});
    });

    // POST /api/auth/login (rate limited; Argon2 verifying performed outside dataMutex)
    server.Post("/api/auth/login", [&state](const httplib::Request& req, httplib::Response& res) {
        json body;
        if (!parseJsonBody(req, res, body)) return;

        std::string email, password;
        bool rememberMe = false;
        if (!extractJsonString(body, "email", email) ||
            !extractJsonString(body, "password", password) ||
            !extractJsonBool(body, "rememberMe", rememberMe, false)) {
            sendError(res, 400, "Invalid login credentials format.");
            return;
        }

        std::string cleanEmail = toLower(trim(email));
        std::string clientIp = getClientIp(req);

        long long retryAfter = 0;
        if (checkLoginRateLimit(state, cleanEmail, clientIp, retryAfter)) {
            res.set_header("Retry-After", std::to_string(retryAfter));
            sendError(
                res,
                429,
                "Too many failed login attempts. Please try again in " + std::to_string(retryAfter) + " seconds."
            );
            return;
        }

        int userId = -1;
        std::string storedHash;
        bool found = false;
        {
            std::lock_guard<std::mutex> lock(state.dataMutex);
            int idx = findUserIndexByEmail(state, cleanEmail);
            if (idx >= 0) {
                found = true;
                userId = state.users[idx].id;
                storedHash = state.users[idx].passwordHash;
            }
        }

        // Always run one Argon2id verification outside the lock to prevent timing leaks and blocking
        bool ok = verifyPasswordOrDummy(password, storedHash, found);
        if (!ok) {
            recordLoginFailure(state, cleanEmail, clientIp);
            sendError(res, 401, "Invalid email or password.");
            return;
        }

        User user;
        std::string token;
        {
            std::lock_guard<std::mutex> lock(state.dataMutex);
            int idx = findUserIndexById(state, userId);
            if (idx < 0 || !constantTimeEquals(state.users[idx].passwordHash, storedHash)) {
                recordLoginFailure(state, cleanEmail, clientIp);
                sendError(res, 401, "Invalid email or password.");
                return;
            }
            token = createSession(state, userId, rememberMe);
            if (token.empty()) {
                sendError(res, 500, "Could not create session.");
                return;
            }
            user = state.users[idx];
        }

        resetLoginRateLimit(state, cleanEmail, clientIp);
        setSessionCookie(req, res, token, rememberMe);
        sendJson(res, 200, json{{"user", userToJson(user)}});
    });

    // POST /api/auth/logout
    server.Post("/api/auth/logout", [&state](const httplib::Request& req, httplib::Response& res) {
        if (hasCookieAuthOnly(req) && !passesCsrfChecks(req, res)) {
            return;
        }
        std::string token = extractSessionToken(req);
        {
            std::lock_guard<std::mutex> lock(state.dataMutex);
            destroySession(state, token);
        }
        clearSessionCookie(req, res);
        sendJson(res, 200, json{{"message", "Logged out successfully."}});
    });

    // POST /api/auth/forgot-password
    server.Post("/api/auth/forgot-password", [](const httplib::Request&, httplib::Response& res) {
        sendError(
            res,
            501,
            "Automated password reset emails are not available in local offline mode. Please contact your project administrator or create a new account."
        );
    });

    // GET /api/auth/me
    server.Get("/api/auth/me", [&state](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        int idx = findUserIndexById(state, userId);
        if (idx < 0) {
            sendError(res, 401, "Account not found.");
            return;
        }
        sendJson(res, 200, json{{"user", userToJson(state.users[idx])}});
    });

    // GET /api/profile
    server.Get("/api/profile", [&state](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        int idx = findUserIndexById(state, userId);
        if (idx < 0) {
            sendError(res, 404, "User not found.");
            return;
        }

        std::vector<Transaction> userTxns = getUserTransactions(state, userId);
        int budgetCount = 0;
        for (size_t i = 0; i < state.budgets.size(); i++) {
            if (state.budgets[i].userId == userId && state.budgets[i].limit > 0) {
                budgetCount++;
            }
        }

        sendJson(res, 200, json{
            {"user", userToJson(state.users[idx])},
            {"stats", {
                {"transactionCount", userTxns.size()},
                {"budgetCount", budgetCount}
            }}
        });
    });

    // PUT /api/profile
    server.Put("/api/profile", [&state](const httplib::Request& req, httplib::Response& res) {
        json body;
        if (!parseJsonBody(req, res, body)) return;

        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        std::string name, email, dateFormat;
        if (!extractJsonString(body, "name", name) ||
            !extractJsonString(body, "email", email) ||
            !extractJsonString(body, "dateFormat", dateFormat)) {
            sendError(res, 400, "Invalid profile fields.");
            return;
        }

        User updated;
        std::string err;
        int status = 400;
        if (!updateUserProfile(state, userId, name, email, dateFormat, updated, err, status)) {
            sendError(res, status, err);
            return;
        }
        sendJson(res, 200, json{{"user", userToJson(updated)}});
    });

    // PUT /api/profile/password (Argon2 hashing/verifying outside lock; revokes other sessions)
    server.Put("/api/profile/password", [&state](const httplib::Request& req, httplib::Response& res) {
        json body;
        if (!parseJsonBody(req, res, body)) return;

        std::string currentPw, newPw;
        if (!extractJsonString(body, "currentPassword", currentPw) ||
            !extractJsonString(body, "newPassword", newPw)) {
            sendError(res, 400, "Invalid password fields.");
            return;
        }

        std::string currentToken = extractSessionToken(req);
        int userId = -1;
        std::string oldHash;
        {
            std::lock_guard<std::mutex> lock(state.dataMutex);
            userId = requireAuth(req, res, state);
            if (userId < 0) return;
            int idx = findUserIndexById(state, userId);
            if (idx < 0) {
                sendError(res, 404, "User not found.");
                return;
            }
            oldHash = state.users[idx].passwordHash;
        }

        if (!verifyPassword(currentPw, oldHash)) {
            sendError(res, 401, "Current password is incorrect.");
            return;
        }
        if (newPw.length() < 8 || newPw.length() > 128) {
            sendError(res, 400, "New password must be between 8 and 128 characters long.");
            return;
        }

        std::string newHash = hashPassword(newPw);
        if (newHash.empty()) {
            sendError(res, 500, "Failed to secure new password.");
            return;
        }

        std::string err;
        int status = 400;
        {
            std::lock_guard<std::mutex> lock(state.dataMutex);
            if (!replaceUserPasswordIfUnchanged(state, userId, oldHash, newHash, currentToken, err, status)) {
                sendError(res, status, err);
                return;
            }
        }
        sendJson(res, 200, json{{"message", "Password updated successfully. Other sessions were signed out."}});
    });

    // DELETE /api/profile (requires currentPassword + "DELETE" confirmation)
    server.Delete("/api/profile", [&state](const httplib::Request& req, httplib::Response& res) {
        json body;
        if (!parseJsonBody(req, res, body)) return;

        int userId = -1;
        std::string oldHash;
        {
            std::lock_guard<std::mutex> lock(state.dataMutex);
            userId = requireAuth(req, res, state);
            if (userId < 0) return;
            int idx = findUserIndexById(state, userId);
            if (idx < 0) {
                sendError(res, 404, "User not found.");
                return;
            }
            oldHash = state.users[idx].passwordHash;
        }

        std::string confirm, currentPw;
        if (!extractJsonString(body, "confirmation", confirm) || confirm != "DELETE") {
            sendError(res, 400, "Type DELETE to confirm account deletion.");
            return;
        }
        if (!extractJsonString(body, "currentPassword", currentPw) || currentPw.empty()) {
            sendError(res, 400, "Please enter your current password to delete your account.");
            return;
        }

        if (!verifyPassword(currentPw, oldHash)) {
            sendError(res, 401, "Current password is incorrect.");
            return;
        }

        {
            std::lock_guard<std::mutex> lock(state.dataMutex);
            int idx = findUserIndexById(state, userId);
            if (idx < 0 || !constantTimeEquals(state.users[idx].passwordHash, oldHash)) {
                sendError(res, 409, "Account state changed concurrently. Please try again.");
                return;
            }
            std::string err;
            if (!deleteUserAccount(state, userId, err)) {
                sendError(res, 500, err);
                return;
            }
        }
        clearSessionCookie(req, res);
        sendJson(res, 200, json{{"message", "Account permanently deleted."}});
    });

    // GET /api/transactions
    server.Get("/api/transactions", [&state](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        TransactionQuery q;
        q.search = getQueryParam(req, "search");
        q.type = getQueryParam(req, "type", "all");
        q.category = getQueryParam(req, "category", "all");
        q.month = getQueryParam(req, "month", "all");
        q.sort = getQueryParam(req, "sort", "newest");
        q.limit = 0;
        std::string limitStr = getQueryParam(req, "limit");
        if (!limitStr.empty()) {
            int lim = 0;
            if (parseStrictInt(limitStr, lim) && lim > 0) q.limit = lim;
        }

        TransactionQueryResult qr = queryTransactionsForUser(state, userId, q);
        json arr = json::array();
        for (size_t i = 0; i < qr.items.size(); i++) {
            arr.push_back(transactionToJson(qr.items[i]));
        }

        std::vector<Transaction> allUser = getUserTransactions(state, userId);
        std::vector<MonthTotal> months;
        buildMonthlyTotals(allUser, months, false);
        bubbleSortMonths(months);
        json monthKeys = json::array();
        for (int i = static_cast<int>(months.size()) - 1; i >= 0; i--) {
            monthKeys.push_back(months[i].month);
        }

        sendJson(res, 200, json{
            {"transactions", arr},
            {"totalCount", qr.totalUserCount},
            {"shownCount", qr.items.size()},
            {"totalIncome", paisaToRupees(qr.totalIncome)},
            {"totalExpense", paisaToRupees(qr.totalExpense)},
            {"net", paisaToRupees(qr.net)},
            {"availableMonths", monthKeys}
        });
    });

    // POST /api/transactions
    server.Post("/api/transactions", [&state](const httplib::Request& req, httplib::Response& res) {
        json body;
        if (!parseJsonBody(req, res, body)) return;

        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        std::string typeRaw, date, description;
        if (!extractJsonString(body, "type", typeRaw) ||
            !extractJsonString(body, "date", date) ||
            !extractJsonString(body, "description", description)) {
            sendError(res, 400, "Invalid transaction field type.");
            return;
        }
        std::string typeStr = toLower(trim(typeRaw));
        int type = 0;
        if (typeStr == "income") type = INCOME;
        else if (typeStr == "expense") type = EXPENSE;

        double amount = 0.0;
        if (!extractJsonAmount(body, "amount", amount)) {
            sendError(res, 400, "Invalid amount. Enter a number greater than 0.");
            return;
        }

        int category = (type == EXPENSE) ? extractJsonCategory(body) : -1;

        Transaction created;
        std::vector<TransactionWarning> warnings;
        std::string err;
        int status = 400;
        if (!addTransactionForUser(state, userId, type, amount, category, date, description, created, warnings, err, status)) {
            sendError(res, status, err);
            return;
        }

        sendJson(res, 201, json{
            {"transaction", transactionToJson(created)},
            {"warnings", warningsToJson(warnings)}
        });
    });

    // PUT /api/transactions/:id
    server.Put(R"(/api/transactions/(\d+))", [&state](const httplib::Request& req, httplib::Response& res) {
        json body;
        if (!parseJsonBody(req, res, body)) return;

        int txnId = 0;
        if (!parseStrictInt(req.matches[1].str(), txnId) || txnId <= 0) {
            sendError(res, 400, "Invalid transaction ID.");
            return;
        }

        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        int idx = findUserTransactionIndexById(state, userId, txnId);
        if (idx < 0) {
            sendError(res, 404, "Transaction not found.");
            return;
        }

        const Transaction& existing = state.transactions[idx];
        double amount = paisaToRupees(existing.amount);
        if (body.contains("amount") && !extractJsonAmount(body, "amount", amount)) {
            sendError(res, 400, "Invalid amount.");
            return;
        }
        int category = existing.category;
        if (existing.type == EXPENSE && body.contains("category")) {
            category = extractJsonCategory(body);
        }
        std::string date = existing.date;
        std::string desc = existing.description;
        if (!extractJsonString(body, "date", date, existing.date) ||
            !extractJsonString(body, "description", desc, existing.description)) {
            sendError(res, 400, "Invalid transaction field type.");
            return;
        }

        Transaction updated;
        std::vector<TransactionWarning> warnings;
        std::string err;
        int status = 400;
        if (!updateTransactionForUser(state, userId, txnId, amount, category, date, desc, updated, warnings, err, status)) {
            sendError(res, status, err);
            return;
        }

        sendJson(res, 200, json{
            {"transaction", transactionToJson(updated)},
            {"warnings", warningsToJson(warnings)}
        });
    });

    // DELETE /api/transactions/:id
    server.Delete(R"(/api/transactions/(\d+))", [&state](const httplib::Request& req, httplib::Response& res) {
        int txnId = 0;
        if (!parseStrictInt(req.matches[1].str(), txnId) || txnId <= 0) {
            sendError(res, 400, "Invalid transaction ID.");
            return;
        }

        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        std::string err;
        int status = 404;
        if (!deleteTransactionForUser(state, userId, txnId, err, status)) {
            sendError(res, status, err);
            return;
        }
        sendJson(res, 200, json{{"deletedId", txnId}});
    });

    // GET /api/budgets
    server.Get("/api/budgets", [&state](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        std::string monthParam = trim(getQueryParam(req, "month"));
        bool fallbackMonth = false;
        std::string monthKey = isValidMonthKey(monthParam) ? monthParam : resolveDefaultMonth(state, userId, fallbackMonth);

        sendJson(res, 200, buildBudgetsPayload(state, userId, monthKey, fallbackMonth));
    });

    // PUT /api/budgets
    server.Put("/api/budgets", [&state](const httplib::Request& req, httplib::Response& res) {
        json body;
        if (!parseJsonBody(req, res, body)) return;

        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        std::string monthRaw;
        if (!extractJsonString(body, "month", monthRaw, "")) {
            sendError(res, 400, "Invalid month field.");
            return;
        }
        bool fallbackMonth = false;
        std::string monthKey = trim(monthRaw);
        if (monthKey.empty()) {
            monthKey = resolveDefaultMonth(state, userId, fallbackMonth);
        }

        long long limits[NUM_CATEGORIES] = {0, 0, 0, 0, 0};
        bool hasCat[NUM_CATEGORIES] = {false, false, false, false, false};

        if (body.contains("limits") && body["limits"].is_object()) {
            const json& mapObj = body["limits"];
            bool anyMatched = false;
            for (int c = 0; c < NUM_CATEGORIES; c++) {
                std::string name = CATEGORY_NAMES[c];
                if (mapObj.contains(name)) {
                    double rawLim = 0.0;
                    if (!extractJsonAmount(mapObj, name, rawLim)) {
                        sendError(res, 400, "Invalid budget amount for " + name + ".");
                        return;
                    }
                    limits[c] = rupeesToPaisa(rawLim);
                    hasCat[c] = true;
                    anyMatched = true;
                }
            }
            if (!anyMatched) {
                sendError(res, 400, "No valid spending categories found in 'limits'.");
                return;
            }
        } else if (body.contains("category")) {
            int c = extractJsonCategory(body);
            double rawLim = 0.0;
            if (c < 0 || !extractJsonAmount(body, "limit", rawLim)) {
                sendError(res, 400, "Provide a valid category and numeric limit.");
                return;
            }
            limits[c] = rupeesToPaisa(rawLim);
            hasCat[c] = true;
        } else {
            sendError(res, 400, "Request must contain a 'limits' object or 'category' + 'limit'.");
            return;
        }

        std::string err;
        int status = 400;
        if (!setUserBudgetLimits(state, userId, monthKey, limits, hasCat, err, status)) {
            sendError(res, status, err);
            return;
        }

        std::string responseMonth = (monthKey == DEFAULT_BUDGET_MONTH)
            ? resolveDefaultMonth(state, userId, fallbackMonth)
            : monthKey;
        sendJson(res, 200, buildBudgetsPayload(state, userId, responseMonth, fallbackMonth));
    });

    // GET /api/dashboard
    server.Get("/api/dashboard", [&state](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        std::string monthParam = trim(getQueryParam(req, "month"));
        bool fallbackMonth = false;
        std::string activeMonth = isValidMonthKey(monthParam) ? monthParam : resolveDefaultMonth(state, userId, fallbackMonth);
        int maxCount = resolveRangeMonths(getQueryParam(req, "range", "6m"));

        std::vector<Transaction> allUser = getUserTransactions(state, userId);
        long long totalBalance = calculateBalance(allUser);

        std::vector<Transaction> monthTxns = getUserTransactionsForMonth(state, userId, activeMonth);
        FinancialSummary monthSummary = computeSummary(monthTxns);

        std::string prevMonth = getPreviousMonthKey(activeMonth);
        std::vector<Transaction> prevTxns = getUserTransactionsForMonth(state, userId, prevMonth);
        long long prevIncome = calculateTotal(prevTxns, INCOME);
        long long prevExpense = calculateTotal(prevTxns, EXPENSE);

        std::vector<MonthTotal> months;
        buildMonthlyTotals(allUser, months, false);
        bubbleSortMonths(months);
        int startIdx = (maxCount > 0 && static_cast<int>(months.size()) > maxCount)
            ? static_cast<int>(months.size()) - maxCount
            : 0;
        json series = json::array();
        for (int i = startIdx; i < static_cast<int>(months.size()); i++) {
            series.push_back(monthTotalToJson(months[i]));
        }

        json mix = json::array();
        for (int c = 0; c < NUM_CATEGORIES; c++) {
            mix.push_back(json{
                {"index", c},
                {"name", CATEGORY_NAMES[c]},
                {"amount", paisaToRupees(monthSummary.categoryTotals[c])},
                {"percent", roundToCents(monthSummary.categoryPercents[c])}
            });
        }

        TransactionQuery rq;
        rq.sort = "newest";
        rq.limit = 6;
        TransactionQueryResult recent = queryTransactionsForUser(state, userId, rq);
        json recentArr = json::array();
        for (size_t i = 0; i < recent.items.size(); i++) {
            recentArr.push_back(transactionToJson(recent.items[i]));
        }

        sendJson(res, 200, json{
            {"activeMonth", activeMonth},
            {"fallbackMonth", fallbackMonth},
            {"totalTransactionCount", allUser.size()},
            {"totalBalance", paisaToRupees(totalBalance)},
            {"monthIncome", paisaToRupees(monthSummary.totalIncome)},
            {"monthExpense", paisaToRupees(monthSummary.totalExpense)},
            {"monthNet", paisaToRupees(monthSummary.balance)},
            {"savingsRate", roundToCents(monthSummary.savingsRate)},
            {"prevMonth", prevMonth},
            {"prevIncome", paisaToRupees(prevIncome)},
            {"prevExpense", paisaToRupees(prevExpense)},
            {"monthlySeries", series},
            {"categoryMix", mix},
            {"budgetSummary", buildBudgetsPayload(state, userId, activeMonth, fallbackMonth)},
            {"recentTransactions", recentArr}
        });
    });

    // GET /api/analytics/summary
    server.Get("/api/analytics/summary", [&state](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        std::string resolvedPeriod;
        bool fallbackMonth = false;
        std::vector<Transaction> scoped = filterByPeriod(state, userId, getQueryParam(req, "period", "latest"), resolvedPeriod, fallbackMonth);
        FinancialSummary s = computeSummary(scoped);

        json highestJson = s.hasExpense ? transactionToJson(s.highestExpense) : json(nullptr);
        json lowestJson = s.hasExpense ? transactionToJson(s.lowestExpense) : json(nullptr);

        sendJson(res, 200, json{
            {"period", resolvedPeriod},
            {"fallbackMonth", fallbackMonth},
            {"incomeCount", s.incomeCount},
            {"expenseCount", s.expenseCount},
            {"totalIncome", paisaToRupees(s.totalIncome)},
            {"totalExpense", paisaToRupees(s.totalExpense)},
            {"balance", paisaToRupees(s.balance)},
            {"savingsRate", roundToCents(s.savingsRate)},
            {"highestExpense", highestJson},
            {"lowestExpense", lowestJson},
            {"topCategory", s.totalExpense > 0 ? json(CATEGORY_NAMES[s.topCategoryIndex]) : json(nullptr)}
        });
    });

    // GET /api/analytics/categories
    server.Get("/api/analytics/categories", [&state](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        std::string resolvedPeriod;
        bool fallbackMonth = false;
        std::vector<Transaction> scoped = filterByPeriod(state, userId, getQueryParam(req, "period", "latest"), resolvedPeriod, fallbackMonth);
        FinancialSummary s = computeSummary(scoped);

        json categories = json::array();
        for (int c = 0; c < NUM_CATEGORIES; c++) {
            categories.push_back(json{
                {"index", c},
                {"name", CATEGORY_NAMES[c]},
                {"amount", paisaToRupees(s.categoryTotals[c])},
                {"percent", roundToCents(s.categoryPercents[c])}
            });
        }

        sendJson(res, 200, json{
            {"period", resolvedPeriod},
            {"fallbackMonth", fallbackMonth},
            {"totalExpense", paisaToRupees(s.totalExpense)},
            {"topCategory", s.totalExpense > 0 ? json(CATEGORY_NAMES[s.topCategoryIndex]) : json(nullptr)},
            {"categories", categories}
        });
    });

    // GET /api/analytics/monthly (same range handling as /api/dashboard, explicitly accepts "all")
    server.Get("/api/analytics/monthly", [&state](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        std::vector<Transaction> allUser = getUserTransactions(state, userId);
        std::vector<MonthTotal> months;
        buildMonthlyTotals(allUser, months, false);
        bubbleSortMonths(months);

        int maxCount = resolveRangeMonths(getQueryParam(req, "range", "6m"));
        int start = (maxCount > 0 && static_cast<int>(months.size()) > maxCount)
            ? static_cast<int>(months.size()) - maxCount
            : 0;

        json arr = json::array();
        for (int i = start; i < static_cast<int>(months.size()); i++) {
            arr.push_back(monthTotalToJson(months[i]));
        }
        sendJson(res, 200, json{{"months", arr}});
    });

    // GET /api/predictions
    server.Get("/api/predictions", [&state](const httplib::Request& req, httplib::Response& res) {
        std::lock_guard<std::mutex> lock(state.dataMutex);
        int userId = requireAuth(req, res, state);
        if (userId < 0) return;

        std::string mode = toLower(trim(getQueryParam(req, "mode", "last3")));
        if (mode != "all" && mode != "last3") mode = "last3";

        bool hasExplicitExclude = req.has_param("excludeLatest");
        bool excludeLatest = false;
        if (hasExplicitExclude) {
            std::string exclStr = toLower(trim(req.get_param_value("excludeLatest")));
            excludeLatest = (exclStr == "true" || exclStr == "1" || exclStr == "yes");
        }

        PredictionResult pr = computePrediction(state, userId, mode, hasExplicitExclude, excludeLatest);

        json histArr = json::array();
        for (size_t i = 0; i < pr.history.size(); i++) {
            histArr.push_back(monthTotalToJson(pr.history[i]));
        }
        json usedArr = json::array();
        for (size_t i = 0; i < pr.monthsUsed.size(); i++) {
            usedArr.push_back(monthTotalToJson(pr.monthsUsed[i]));
        }
        json byCat = json::array();
        for (int c = 0; c < NUM_CATEGORIES; c++) {
            long long est = pr.predictedByCategory[c];
            long long limit = pr.budgetLimits[c];
            byCat.push_back(json{
                {"index", c},
                {"name", CATEGORY_NAMES[c]},
                {"predicted", paisaToRupees(est)},
                {"limit", paisaToRupees(limit)},
                {"exceedsLimit", (limit > 0 && est > limit)}
            });
        }

        sendJson(res, 200, json{
            {"available", pr.available},
            {"reason", pr.reason},
            {"mode", mode},
            {"excludeLatest", pr.excludeLatestApplied},
            {"targetMonth", pr.targetMonth},
            {"latestDataMonth", pr.latestDataMonth},
            {"excludedMonth", pr.excludedMonth},
            {"totalHistoryMonths", pr.history.size()},
            {"history", histArr},
            {"monthsUsed", usedArr},
            {"predictedTotal", paisaToRupees(pr.predictedTotal)},
            {"predictedIncome", paisaToRupees(pr.predictedIncome)},
            {"expectedRemainingBalance", paisaToRupees(pr.predictedIncome - pr.predictedTotal)},
            {"predictedByCategory", byCat},
            {"budgetCeiling", paisaToRupees(pr.budgetCeiling)},
            {"currentBalance", paisaToRupees(pr.currentBalance)},
            {"exceedsBalance", pr.exceedsBalance},
            {"lowConfidence", pr.lowConfidence}
        });
    });
}
