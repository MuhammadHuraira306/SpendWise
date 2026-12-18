#include "helpers.h"

#include <cctype>
#include <cmath>
#include <cstdlib>
#include <ctime>
#include <fstream>
#include <iomanip>
#include <sstream>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <bcrypt.h>
#pragma comment(lib, "bcrypt.lib")
#endif

// Converts a string to lowercase
std::string toLower(std::string text) {
    for (size_t i = 0; i < text.length(); i++) {
        text[i] = static_cast<char>(std::tolower(static_cast<unsigned char>(text[i])));
    }
    return text;
}

// Removes leading and trailing ASCII whitespace
std::string trim(const std::string& text) {
    size_t start = 0;
    while (start < text.length() && std::isspace(static_cast<unsigned char>(text[start]))) {
        start++;
    }
    size_t end = text.length();
    while (end > start && std::isspace(static_cast<unsigned char>(text[end - 1]))) {
        end--;
    }
    return text.substr(start, end - start);
}

// Replaces '|' (delimiter) and strips CR/LF so text cannot corrupt line-based storage
std::string sanitizeField(const std::string& text) {
    std::string out;
    out.reserve(text.length());
    for (size_t i = 0; i < text.length(); i++) {
        char ch = text[i];
        if (ch == '|') {
            out.push_back('/');
        } else if (ch == '\r' || ch == '\n') {
            out.push_back(' ');
        } else {
            out.push_back(ch);
        }
    }
    return trim(out);
}

// Splits a line into pieces wherever the separator appears (preserved from SpendWise_Final.cpp)
std::vector<std::string> splitLine(const std::string& line, char separator) {
    std::vector<std::string> parts;
    std::string piece;
    std::stringstream ss(line);

    while (std::getline(ss, piece, separator)) {
        parts.push_back(piece);
    }

    // Preserve empty trailing field if line ends with separator
    if (!line.empty() && line.back() == separator) {
        parts.push_back("");
    }
    return parts;
}

// Rounds an amount to 2 decimal places (preserved from SpendWise_Final.cpp)
double roundToCents(double value) {
    return std::floor(value * 100.0 + 0.5) / 100.0;
}

std::string formatAmountTwoDecimals(double value) {
    std::ostringstream oss;
    oss << std::fixed << std::setprecision(2) << value;
    return oss.str();
}

bool parseStrictInt(const std::string& text, int& outValue) {
    std::string t = trim(text);
    if (t.empty()) return false;
    std::stringstream ss(t);
    int value = 0;
    char extra = '\0';
    if (ss >> value && !(ss >> extra)) {
        outValue = value;
        return true;
    }
    return false;
}

bool parseStrictDouble(const std::string& text, double& outValue) {
    std::string t = trim(text);
    if (t.empty()) return false;
    std::stringstream ss(t);
    double value = 0.0;
    char extra = '\0';
    if (ss >> value && !(ss >> extra) && std::isfinite(value)) {
        outValue = value;
        return true;
    }
    return false;
}

// Checks whether a year is a leap year (preserved from SpendWise_Final.cpp)
bool isLeapYear(int year) {
    return (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0);
}

// Checks that the date is in DD-MM-YYYY format and actually exists (preserved)
bool isValidDate(const std::string& date) {
    if (date.length() != 10 || date[2] != '-' || date[5] != '-') {
        return false;
    }

    for (int i = 0; i < 10; i++) {
        if (i == 2 || i == 5) continue;
        if (!std::isdigit(static_cast<unsigned char>(date[i]))) {
            return false;
        }
    }

    int day = std::stoi(date.substr(0, 2));
    int month = std::stoi(date.substr(3, 2));
    int year = std::stoi(date.substr(6, 4));

    if (year < 1900 || year > 2100) return false;
    if (month < 1 || month > 12) return false;

    int maxDay = DAYS_IN_MONTH[month - 1];
    if (month == 2 && isLeapYear(year)) {
        maxDay = 29;
    }

    return day >= 1 && day <= maxDay;
}

// Checks YYYY-MM format
bool isValidMonthKey(const std::string& monthKey) {
    if (monthKey.length() != 7 || monthKey[4] != '-') return false;
    for (int i = 0; i < 7; i++) {
        if (i == 4) continue;
        if (!std::isdigit(static_cast<unsigned char>(monthKey[i]))) return false;
    }
    int year = std::stoi(monthKey.substr(0, 4));
    int month = std::stoi(monthKey.substr(5, 2));
    return year >= 1900 && year <= 2100 && month >= 1 && month <= 12;
}

// Basic practical email validation
bool isValidEmail(const std::string& email) {
    std::string e = trim(email);
    if (e.length() < 5 || e.length() > 120) return false;
    if (e.find(' ') != std::string::npos || e.find('|') != std::string::npos) return false;
    size_t atPos = e.find('@');
    if (atPos == std::string::npos || atPos == 0 || atPos != e.rfind('@')) return false;
    size_t dotPos = e.find('.', atPos + 2);
    if (dotPos == std::string::npos || dotPos >= e.length() - 1) return false;
    return true;
}

bool isValidDateFormat(const std::string& fmt) {
    return fmt == "MMM DD, YYYY" || fmt == "DD-MM-YYYY" || fmt == "YYYY-MM-DD";
}

// Turns DD-MM-YYYY into YYYY-MM (preserved from SpendWise_Final.cpp)
std::string getMonthKey(const std::string& date) {
    if (date.length() < 10) return "";
    return date.substr(6, 4) + "-" + date.substr(3, 2);
}

std::string getNextMonthKey(const std::string& monthKey) {
    if (!isValidMonthKey(monthKey)) return monthKey;
    int year = std::stoi(monthKey.substr(0, 4));
    int month = std::stoi(monthKey.substr(5, 2));
    if (month == 12) {
        year++;
        month = 1;
    } else {
        month++;
    }
    std::ostringstream oss;
    oss << year << "-" << std::setw(2) << std::setfill('0') << month;
    return oss.str();
}

// DD-MM-YYYY -> YYYY-MM-DD for chronological sorting
std::string getDateSortKey(const std::string& date) {
    if (date.length() < 10) return date;
    return date.substr(6, 4) + "-" + date.substr(3, 2) + "-" + date.substr(0, 2);
}

std::string getCurrentMonthKey() {
    std::time_t now = std::time(nullptr);
    std::tm tmBuf;
#ifdef _WIN32
    localtime_s(&tmBuf, &now);
#else
    localtime_r(&now, &tmBuf);
#endif
    std::ostringstream oss;
    oss << (tmBuf.tm_year + 1900) << "-"
        << std::setw(2) << std::setfill('0') << (tmBuf.tm_mon + 1);
    return oss.str();
}

// Returns the name of a transaction type (preserved)
std::string getTypeName(int type) {
    if (type == INCOME) return "Income";
    return "Expense";
}

// Returns the name of a category ("N/A" for income) (preserved)
std::string getCategoryName(int category) {
    if (category < 0 || category >= NUM_CATEGORIES) return "N/A";
    return CATEGORY_NAMES[category];
}

// Returns array index of a category name, or -1 if not found (preserved)
int getCategoryIndex(const std::string& name) {
    for (int i = 0; i < NUM_CATEGORIES; i++) {
        if (name == CATEGORY_NAMES[i]) return i;
    }
    return -1;
}

// Accepts either index "0".."4" or case-insensitive category name
int parseCategoryParam(const std::string& raw) {
    std::string t = trim(raw);
    if (t.empty()) return -1;
    int idx = -1;
    if (parseStrictInt(t, idx)) {
        if (idx >= 0 && idx < NUM_CATEGORIES) return idx;
        return -1;
    }
    std::string lower = toLower(t);
    for (int i = 0; i < NUM_CATEGORIES; i++) {
        if (toLower(CATEGORY_NAMES[i]) == lower) return i;
    }
    return -1;
}

long long getCurrentUnixTime() {
    return static_cast<long long>(std::time(nullptr));
}

bool fillRandomBytes(uint8_t* buffer, size_t length) {
#ifdef _WIN32
    NTSTATUS status = BCryptGenRandom(
        nullptr,
        buffer,
        static_cast<ULONG>(length),
        BCRYPT_USE_SYSTEM_PREFERRED_RNG
    );
    return status == 0;
#else
    std::ifstream urandom("/dev/urandom", std::ios::binary);
    if (!urandom) return false;
    urandom.read(reinterpret_cast<char*>(buffer), static_cast<std::streamsize>(length));
    return urandom.good();
#endif
}

std::string bytesToHex(const uint8_t* bytes, size_t length) {
    static const char HEX[] = "0123456789abcdef";
    std::string out;
    out.reserve(length * 2);
    for (size_t i = 0; i < length; i++) {
        out.push_back(HEX[(bytes[i] >> 4) & 0x0F]);
        out.push_back(HEX[bytes[i] & 0x0F]);
    }
    return out;
}

static int hexCharVal(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

bool hexToBytes(const std::string& hex, std::vector<uint8_t>& outBytes) {
    if (hex.length() % 2 != 0) return false;
    outBytes.clear();
    outBytes.reserve(hex.length() / 2);
    for (size_t i = 0; i < hex.length(); i += 2) {
        int hi = hexCharVal(hex[i]);
        int lo = hexCharVal(hex[i + 1]);
        if (hi < 0 || lo < 0) return false;
        outBytes.push_back(static_cast<uint8_t>((hi << 4) | lo));
    }
    return true;
}

std::string generateRandomHex(size_t numBytes) {
    std::vector<uint8_t> buf(numBytes);
    if (!fillRandomBytes(buf.data(), numBytes)) {
        return "";
    }
    return bytesToHex(buf.data(), numBytes);
}

bool constantTimeEquals(const std::string& a, const std::string& b) {
    if (a.length() != b.length()) return false;
    unsigned char diff = 0;
    for (size_t i = 0; i < a.length(); i++) {
        diff |= static_cast<unsigned char>(a[i] ^ b[i]);
    }
    return diff == 0;
}
