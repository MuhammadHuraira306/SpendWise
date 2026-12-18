#ifndef SPENDWISE_API_H
#define SPENDWISE_API_H

#include "structures.h"
#include "httplib.h"

void registerApiRoutes(httplib::Server& server, AppState& state);

#endif // SPENDWISE_API_H
