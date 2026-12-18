# SpendWise C++ Backend Makefile
# Linux:          make
# Windows MinGW:  mingw32-make windows

CXX       = g++
CC        = gcc
CXXFLAGS  = -std=c++17 -O2 -Wall -Wextra -Ithird_party -Ibackend
CFLAGS    = -O2
SRCS      = backend/main.cpp backend/helpers.cpp backend/storage.cpp \
            backend/auth.cpp backend/transactions.cpp backend/calculations.cpp \
            backend/budgets.cpp backend/predictions.cpp backend/api.cpp
MONO_OBJ  = build/monocypher.o

all: build $(MONO_OBJ)
	$(CXX) $(CXXFLAGS) $(SRCS) $(MONO_OBJ) -pthread -o spendwise

windows: build $(MONO_OBJ)
	$(CXX) $(CXXFLAGS) $(SRCS) $(MONO_OBJ) -lws2_32 -lbcrypt -o spendwise.exe

build:
	mkdir -p build

$(MONO_OBJ): third_party/monocypher.c third_party/monocypher.h
	$(CC) $(CFLAGS) -c third_party/monocypher.c -o $(MONO_OBJ)

clean:
	rm -rf build spendwise spendwise.exe

.PHONY: all windows clean build
