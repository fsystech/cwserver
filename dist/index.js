"use strict";
// Copyright (c) 2022 FSys Tech Ltd.
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createWriteStream = exports.safeJsonParse = exports.normalizeFormPayload = exports.safeJsonStringify = exports.FileDescription = exports.FileInfoCacheHandler = exports.appVersion = exports.readAppVersion = exports.App = exports.ServerEncryption = exports.SessionSecurity = exports.LogTime = exports.ShadowLogger = exports.Logger = exports.ConsoleColor = exports.getTrustProxy = exports.setTrustProxy = exports.parseIp = exports.getPeerIp = exports.getClientIp = exports.HttpStatusCode = exports.setMimeType = exports.getMimeType = exports.defaultHeaders = exports.getBodyParser = exports.createProjectTemplate = exports.Session = exports.wsClient = exports.socketInitilizer = exports.HttpMimeHandler = exports.registerView = exports.HttpCache = exports.Encryption = exports.initilizeServer = exports.Streamer = exports.parseCookie = exports.Util = exports.fsw = void 0;
// 3:56 PM 5/9/2020
// by rajib chy
exports.fsw = __importStar(require("./lib/fsw"));
var app_util_1 = require("./lib/app-util");
Object.defineProperty(exports, "Util", { enumerable: true, get: function () { return app_util_1.Util; } });
var help_1 = require("./lib/help");
Object.defineProperty(exports, "parseCookie", { enumerable: true, get: function () { return help_1.parseCookie; } });
var web_streamer_1 = require("./lib/web-streamer");
Object.defineProperty(exports, "Streamer", { enumerable: true, get: function () { return web_streamer_1.Streamer; } });
var server_1 = require("./lib/server");
Object.defineProperty(exports, "initilizeServer", { enumerable: true, get: function () { return server_1.initilizeServer; } });
var encryption_1 = require("./lib/encryption");
Object.defineProperty(exports, "Encryption", { enumerable: true, get: function () { return encryption_1.Encryption; } });
var http_cache_1 = require("./lib/http-cache");
Object.defineProperty(exports, "HttpCache", { enumerable: true, get: function () { return http_cache_1.HttpCache; } });
var app_view_1 = require("./lib/app-view");
Object.defineProperty(exports, "registerView", { enumerable: true, get: function () { return app_view_1.registerView; } });
var http_mime_1 = require("./lib/http-mime");
Object.defineProperty(exports, "HttpMimeHandler", { enumerable: true, get: function () { return http_mime_1.HttpMimeHandler; } });
var ws_1 = require("./lib/ws");
Object.defineProperty(exports, "socketInitilizer", { enumerable: true, get: function () { return ws_1.socketInitilizer; } });
Object.defineProperty(exports, "wsClient", { enumerable: true, get: function () { return ws_1.wsClient; } });
var session_1 = require("./lib/session");
Object.defineProperty(exports, "Session", { enumerable: true, get: function () { return session_1.Session; } });
var project_template_1 = require("./lib/project-template");
Object.defineProperty(exports, "createProjectTemplate", { enumerable: true, get: function () { return project_template_1.createProjectTemplate; } });
var body_parser_1 = require("./lib/body-parser");
Object.defineProperty(exports, "getBodyParser", { enumerable: true, get: function () { return body_parser_1.getBodyParser; } });
var default_headers_1 = require("./lib/default-headers");
Object.defineProperty(exports, "defaultHeaders", { enumerable: true, get: function () { return __importDefault(default_headers_1).default; } });
var http_mime_types_1 = require("./lib/http-mime-types");
Object.defineProperty(exports, "getMimeType", { enumerable: true, get: function () { return http_mime_types_1.getMimeType; } });
Object.defineProperty(exports, "setMimeType", { enumerable: true, get: function () { return http_mime_types_1.setMimeType; } });
var http_status_code_1 = require("./lib/http-status-code");
Object.defineProperty(exports, "HttpStatusCode", { enumerable: true, get: function () { return http_status_code_1.HttpStatusCode; } });
var network_utils_1 = require("./lib/network-utils");
Object.defineProperty(exports, "getClientIp", { enumerable: true, get: function () { return network_utils_1.getClientIp; } });
Object.defineProperty(exports, "getPeerIp", { enumerable: true, get: function () { return network_utils_1.getPeerIp; } });
Object.defineProperty(exports, "parseIp", { enumerable: true, get: function () { return network_utils_1.parseIp; } });
Object.defineProperty(exports, "setTrustProxy", { enumerable: true, get: function () { return network_utils_1.setTrustProxy; } });
Object.defineProperty(exports, "getTrustProxy", { enumerable: true, get: function () { return network_utils_1.getTrustProxy; } });
var logger_1 = require("./lib/logger");
Object.defineProperty(exports, "ConsoleColor", { enumerable: true, get: function () { return logger_1.ConsoleColor; } });
Object.defineProperty(exports, "Logger", { enumerable: true, get: function () { return logger_1.Logger; } });
Object.defineProperty(exports, "ShadowLogger", { enumerable: true, get: function () { return logger_1.ShadowLogger; } });
Object.defineProperty(exports, "LogTime", { enumerable: true, get: function () { return logger_1.LogTime; } });
var server_2 = require("./lib/server");
Object.defineProperty(exports, "SessionSecurity", { enumerable: true, get: function () { return server_2.SessionSecurity; } });
Object.defineProperty(exports, "ServerEncryption", { enumerable: true, get: function () { return server_2.ServerEncryption; } });
var server_core_1 = require("./lib/server-core");
Object.defineProperty(exports, "App", { enumerable: true, get: function () { return server_core_1.App; } });
Object.defineProperty(exports, "readAppVersion", { enumerable: true, get: function () { return server_core_1.readAppVersion; } });
Object.defineProperty(exports, "appVersion", { enumerable: true, get: function () { return server_core_1.appVersion; } });
var file_info_1 = require("./lib/file-info");
Object.defineProperty(exports, "FileInfoCacheHandler", { enumerable: true, get: function () { return file_info_1.FileInfoCacheHandler; } });
Object.defineProperty(exports, "FileDescription", { enumerable: true, get: function () { return file_info_1.FileDescription; } });
var form_sanitize_1 = require("./lib/form-sanitize");
Object.defineProperty(exports, "safeJsonStringify", { enumerable: true, get: function () { return form_sanitize_1.safeJsonStringify; } });
Object.defineProperty(exports, "normalizeFormPayload", { enumerable: true, get: function () { return form_sanitize_1.normalizeFormPayload; } });
Object.defineProperty(exports, "safeJsonParse", { enumerable: true, get: function () { return form_sanitize_1.safeJsonParse; } });
var fs_compat_1 = require("./lib/fs-compat");
Object.defineProperty(exports, "createWriteStream", { enumerable: true, get: function () { return fs_compat_1.createWriteStream; } });
//# sourceMappingURL=index.js.map