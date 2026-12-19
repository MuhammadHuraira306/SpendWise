#include "api.h"
#include "helpers.h"
#include "storage.h"
#include "structures.h"
#include "httplib.h"

#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>

int main(int argc, char* argv[]) {
    AppState state;
    state.dataDir = "data";
    const char* envDataDir = std::getenv("DATA_DIR");
    if (envDataDir != nullptr && envDataDir[0] != '\0') {
        state.dataDir = envDataDir;
    }

    int port = 3000;
    const char* envPort = std::getenv("PORT");
    if (envPort != nullptr) {
        int parsed = 0;
        if (parseStrictInt(envPort, parsed) && parsed > 0 && parsed <= 65535) {
            port = parsed;
        }
    }
    if (argc >= 2) {
        int parsed = 0;
        if (parseStrictInt(argv[1], parsed) && parsed > 0 && parsed <= 65535) {
            port = parsed;
        }
    }

    std::string host = "0.0.0.0";
    const char* envHost = std::getenv("HOST");
    if (envHost != nullptr && envHost[0] != '\0') {
        host = trim(envHost);
    }

    std::cout << "==========================================" << std::endl;
    std::cout << "   SPENDWISE - C++ HTTP API SERVER" << std::endl;
    std::cout << "==========================================" << std::endl;

    loadAllData(state);

    httplib::Server server;

    // Limit request body size (1 MB max for JSON API requests)
    server.set_payload_max_length(1024 * 1024);

    // Block any attempt to access server-side data files
    server.set_pre_routing_handler([](const httplib::Request& req, httplib::Response& res) {
        std::string p = toLower(req.path);
        if (p.find("..") != std::string::npos ||
            p.rfind("/data", 0) == 0 ||
            p.rfind("/backend", 0) == 0 ||
            p.rfind("/third_party", 0) == 0) {
            res.status = 403;
            res.set_header("Cache-Control", "no-store");
            res.set_content(R"({"error":"Forbidden"})", "application/json");
            return httplib::Server::HandlerResponse::Handled;
        }
        return httplib::Server::HandlerResponse::Unhandled;
    });

    // Global exception handler so malformed inputs never crash the server
    server.set_exception_handler([](const httplib::Request&, httplib::Response& res, std::exception_ptr) {
        res.status = 500;
        res.set_header("Cache-Control", "no-store");
        res.set_content(R"({"error":"Internal server error."})", "application/json");
    });

    // Prevent browser/bfcache from storing authenticated HTML pages with sensitive data,
    // and ensure JS/CSS assets revalidate so mobile clients never run stale cached UI code
    server.set_post_routing_handler([](const httplib::Request& req, httplib::Response& res) {
        std::string ct = res.get_header_value("Content-Type");
        if (ct.find("text/html") != std::string::npos || req.path.rfind("/api/", 0) == 0) {
            res.set_header("Cache-Control", "no-store, no-cache, must-revalidate, private");
            res.set_header("Pragma", "no-cache");
        } else if (ct.find("javascript") != std::string::npos ||
                   ct.find("text/css") != std::string::npos ||
                   (req.path.size() >= 3 && req.path.rfind(".js") == req.path.size() - 3) ||
                   (req.path.size() >= 4 && req.path.rfind(".css") == req.path.size() - 4)) {
            res.set_header("Cache-Control", "no-cache, must-revalidate");
            res.set_header("Pragma", "no-cache");
        }
    });

    // Lightweight health check endpoint for container platforms
    server.Get("/healthz", [](const httplib::Request&, httplib::Response& res) {
        res.status = 200;
        res.set_content(R"({"status":"ok"})", "application/json");
    });

    // Register all JSON API routes
    registerApiRoutes(server, state);

    // Serve static frontend files exclusively from ./frontend
    std::string frontendDir = "frontend";
    if (std::filesystem::exists(frontendDir) && std::filesystem::is_directory(frontendDir)) {
        server.set_mount_point("/", frontendDir);
        std::cout << "[server] Serving frontend from ./" << frontendDir << std::endl;
    } else {
        std::cout << "[server] Warning: ./frontend directory not found; API-only mode." << std::endl;
    }

    // Friendly 404 handler (JSON for /api/*, 404 page or plain text otherwise)
    server.set_error_handler([frontendDir](const httplib::Request& req, httplib::Response& res) {
        if (req.path.rfind("/api/", 0) == 0) {
            if (res.body.empty()) {
                res.set_content(R"({"error":"API endpoint not found."})", "application/json");
            }
            return;
        }
        if (res.status == 404 && res.body.empty()) {
            std::string notFoundPath = frontendDir + "/code__404_not_found.html";
            std::ifstream in(notFoundPath, std::ios::binary);
            if (in.is_open()) {
                std::ostringstream buf;
                buf << in.rdbuf();
                res.set_content(buf.str(), "text/html; charset=utf-8");
            } else {
                res.set_content("404 Not Found — SpendWise", "text/plain; charset=utf-8");
            }
        }
    });

    std::cout << "[server] Data directory: " << state.dataDir << std::endl;
    std::cout << "[server] Listening on http://" << host << ":" << port << std::endl;

    if (!server.listen(host, port)) {
        std::cerr << "[server] Failed to bind to " << host << ":" << port << std::endl;
        return 1;
    }
    return 0;
}
