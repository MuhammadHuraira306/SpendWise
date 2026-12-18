# SpendWise C++ Backend Makefile
# Linux:          make
# Windows MinGW:  mingw32-make windows
# Sanitizers:     make sanitize

CXX       = g++
CC        = gcc
CXXFLAGS  = -std=c++17 -O2 -Wall -Wextra -Ithird_party -Ibackend
CFLAGS    = -O2
SRCS      = backend/main.cpp backend/helpers.cpp backend/storage.cpp \
            backend/auth.cpp backend/transactions.cpp backend/calculations.cpp \
            backend/budgets.cpp backend/predictions.cpp backend/api.cpp
OBJS      = $(patsubst backend/%.cpp,build/%.o,$(SRCS))
MONO_OBJ  = build/monocypher.o
HEADERS   = backend/structures.h backend/helpers.h backend/storage.h \
            backend/auth.h backend/transactions.h backend/calculations.h \
            backend/budgets.h backend/predictions.h backend/api.h

all: spendwise

spendwise: $(OBJS) $(MONO_OBJ)
	$(CXX) $(CXXFLAGS) $(OBJS) $(MONO_OBJ) -pthread -o spendwise

build/%.o: backend/%.cpp $(HEADERS) | build
	$(CXX) $(CXXFLAGS) -c $< -o $@

windows: build $(MONO_OBJ)
	$(CXX) $(CXXFLAGS) $(SRCS) $(MONO_OBJ) -lws2_32 -lbcrypt -o spendwise.exe

sanitize: build $(MONO_OBJ)
	$(CXX) -std=c++17 -O1 -g -Wall -Wextra -fsanitize=address,undefined -fno-omit-frame-pointer -Ithird_party -Ibackend $(SRCS) $(MONO_OBJ) -pthread -o spendwise_san

build:
	mkdir -p build

$(MONO_OBJ): third_party/monocypher.c third_party/monocypher.h | build
	$(CC) $(CFLAGS) -c third_party/monocypher.c -o $(MONO_OBJ)

clean:
	rm -rf build spendwise spendwise.exe spendwise_san

.PHONY: all windows sanitize clean
