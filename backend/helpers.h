#ifndef SPENDWISE_HELPERS_H
#define SPENDWISE_HELPERS_H

#include "structures.h"
#include <cstdint>
#include <string>
#include <vector>

// String and field helpers
std::string toLower(std::string text);
std::string trim(const std::string& text);
std::string sanitizeField(const std::string& text);
std::vector<std::string> splitLine(const std::string& line, char separator);

// Number & money helpers (preserved from SpendWise_Final.cpp)
double roundToCents(double value);
std::string formatAmountTwoDecimals(double value);
bool parseStrictInt(const std::string& text, int& outValue);
bool parseStrictDouble(const std::string& text, double& outValue);

// Date & validation helpers (preserved from SpendWise_Final.cpp)
bool isLeapYear(int year);
bool isValidDate(const std::string& date);
bool isValidMonthKey(const std::string& monthKey);
bool isValidEmail(const std::string& email);
bool isValidDateFormat(const std::string& fmt);
std::string getMonthKey(const std::string& date);
std::string getNextMonthKey(const std::string& monthKey);
std::string getDateSortKey(const std::string& date);
std::string getCurrentMonthKey();

// Category & type helpers (preserved from SpendWise_Final.cpp)
std::string getTypeName(int type);
std::string getCategoryName(int category);
int getCategoryIndex(const std::string& name);
int parseCategoryParam(const std::string& raw);

// Time & crypto helpers
long long getCurrentUnixTime();
bool fillRandomBytes(uint8_t* buffer, size_t length);
std::string bytesToHex(const uint8_t* bytes, size_t length);
bool hexToBytes(const std::string& hex, std::vector<uint8_t>& outBytes);
std::string generateRandomHex(size_t numBytes);
bool constantTimeEquals(const std::string& a, const std::string& b);

#endif // SPENDWISE_HELPERS_H
