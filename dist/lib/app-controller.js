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
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Controller = void 0;
// 11:16 PM 5/2/2020
// by rajib chy
const http_mime_1 = require("./http-mime");
const http_status_1 = require("./http-status");
const app_static_1 = require("./app-static");
const app_router_1 = require("./app-router");
const file_info_1 = require("./file-info");
/**
 * Extracts the file name (the part after the last slash) from a path.
 *
 * @param path Path to inspect.
 * @returns The file name, or undefined when the path contains no slash.
 */
function getFileName(path) {
    const index = path.lastIndexOf("/");
    if (index < 0)
        return void 0;
    return path.substring(index + 1);
}
/**
 * Deletes from a route map every entry whose key does not match any of the skip patterns.
 *
 * @param skip List of patterns (joined into one regular expression) for routes to keep.
 * @param router Route map that is modified in place.
 */
function _deleteRouter(skip, router) {
    const re = new RegExp(skip.join('|'));
    for (const [key] of router) {
        if (!re.test(key)) {
            router.delete(key);
        }
    }
}
/**
 * Create duplicate `route` error message
 * @param method `route` group
 * @param route `route` path
 * @returns {string} duplicate `route` error message
 */
const _createDRM = (method, route) => {
    return `This given "${method}" route ${route} already exists in route table`;
};
class Controller {
    /**
     * Gets the HTTP mime handler used to serve static mime-typed files.
     *
     * @returns The HttpMimeHandler instance owned by this controller.
     */
    get httpMimeHandler() {
        return this._httpMimeHandler;
    }
    /**
     * Creates a controller with fresh file info cache and mime handler.
     *
     * @param hasDefaultExt Whether the server uses a default extension, which enables extension-less url handling.
     */
    constructor(hasDefaultExt) {
        this._routeTable = { any: new Map(), get: new Map(), post: new Map(), router: [] };
        this._fileInfo = new file_info_1.FileInfoCacheHandler();
        this._httpMimeHandler = new http_mime_1.HttpMimeHandler();
        this._hasDefaultExt = hasDefaultExt;
    }
    /**
     * Clears all registered get, post and any routes and the parameterized router list.
     */
    reset() {
        this._routeTable.get.clear();
        this._routeTable.post.clear();
        this._routeTable.any.clear();
        this._routeTable.router.length = 0;
    }
    /**
     * Finds a parameterized route matching the request path and method and invokes its handler with the
     * extracted request parameters.
     *
     * @param ctx Current request context.
     * @returns A promise resolving to true if a route handler was found and invoked, otherwise false.
     */
    fireHandlerAsync(ctx) {
        return __awaiter(this, void 0, void 0, function* () {
            if (this._routeTable.router.length === 0)
                return false;
            const routeInfo = (0, app_router_1.getRouteInfo)(ctx.path, this._routeTable.router, ctx.req.method || "GET");
            if (!routeInfo) {
                return false;
            }
            const asyncHandler = routeInfo.layer.handler;
            return yield asyncHandler(ctx, routeInfo.requestParam), true;
        });
    }
    /**
     * Removes all registered routes except those matching the given patterns. With no arguments, resets
     * the whole route table.
     *
     * @param args Route patterns to keep; every other route is deleted.
     */
    delete(...args) {
        if (args.length === 0)
            return this.reset();
        _deleteRouter(args, this._routeTable.get);
        _deleteRouter(args, this._routeTable.post);
        _deleteRouter(args, this._routeTable.any);
        this._routeTable.router = this._routeTable.router.filter((a) => {
            if (args.some(skp => a.route.indexOf(skp) > -1))
                return true;
            return false;
        });
    }
    /**
     * Registers a handler for GET requests on a route. Routes containing ":" or "*" are also added to the
     * parameterized router. Throws if the route already exists as a get or any route.
     *
     * @param route Route path, optionally with parameters or wildcards.
     * @param next Handler invoked for matching requests.
     * @returns The controller itself, for chaining.
     */
    get(route, next) {
        if (this._routeTable.get.has(route))
            throw new Error(_createDRM('get', route));
        if (this._routeTable.any.has(route))
            throw new Error(_createDRM('get', route));
        if (route !== "/" && (route.indexOf(":") > -1 || route.indexOf("*") > -1)) {
            this._routeTable.router.push({
                method: "GET",
                handler: next,
                route,
                pathArray: route.split("/"),
                routeMatcher: (0, app_router_1.getRouteMatcher)(route)
            });
        }
        this._routeTable.get.set(route, next);
        return this;
    }
    /**
     * Registers a handler for POST requests on a route. Routes containing ":" or "*" are also added to the
     * parameterized router. Throws if the route already exists as a post or any route.
     *
     * @param route Route path, optionally with parameters or wildcards.
     * @param next Handler invoked for matching requests.
     * @returns The controller itself, for chaining.
     */
    post(route, next) {
        if (this._routeTable.post.has(route))
            throw new Error(_createDRM('post', route));
        if (this._routeTable.any.has(route))
            throw new Error(_createDRM('post', route));
        if (route !== "/" && (route.indexOf(":") > -1 || route.indexOf("*") > -1)) {
            this._routeTable.router.push({
                method: "POST",
                handler: next,
                route,
                pathArray: route.split("/"),
                routeMatcher: (0, app_router_1.getRouteMatcher)(route)
            });
        }
        this._routeTable.post.set(route, next);
        return this;
    }
    /**
     * Registers a handler for any HTTP method on a route. Routes containing ":" or "*" are also added to
     * the parameterized router. Throws if the route already exists as a get, post or any route.
     *
     * @param route Route path, optionally with parameters or wildcards.
     * @param next Handler invoked for matching requests.
     * @returns The controller itself, for chaining.
     */
    any(route, next) {
        if (this._routeTable.post.has(route))
            throw new Error(_createDRM('post', route));
        if (this._routeTable.get.has(route))
            throw new Error(_createDRM('get', route));
        if (this._routeTable.any.has(route))
            throw new Error(_createDRM('any', route));
        if (route !== "/" && (route.indexOf(":") > -1 || route.indexOf("*") > -1)) {
            this._routeTable.router.push({
                method: "ANY",
                handler: next,
                route,
                pathArray: route.split("/"),
                routeMatcher: (0, app_router_1.getRouteMatcher)(route)
            });
        }
        this._routeTable.any.set(route, next);
        return this;
    }
    /**
     * Looks for a configured default document in the requested directory and renders the first one that
     * exists; otherwise responds with 404.
     *
     * @param ctx Current request context.
     * @returns A promise that resolves when the response has been rendered or passed on as 404.
     */
    passDefaultDocAsync(ctx) {
        return __awaiter(this, void 0, void 0, function* () {
            const rpath = ctx.req.path;
            const { defaultDoc, defaultExt } = ctx.server.config;
            for (const name of defaultDoc) {
                const path = ctx.server.mapPath(`/${rpath}${name}${defaultExt}`);
                const status = yield this._fileInfo.existsAsync(path);
                if (ctx.isDisposed)
                    return;
                if (!status.exists)
                    continue;
                return ctx.res.render(ctx, status.url);
            }
            if (ctx.isDisposed)
                return;
            return ctx.next(404);
        });
    }
    /**
     * Handles extension-less requests: serves a default document for directory paths, or, when a default
     * extension is configured, maps the path to a file with that extension and renders it. Falls back to
     * 404 or transfers error-code file names to the matching error page.
     *
     * @param ctx Current request context.
     * @returns A promise that resolves once the request has been rendered or passed on.
     */
    sendDefaultDocAsync(ctx) {
        return __awaiter(this, void 0, void 0, function* () {
            const rpath = ctx.req.path;
            if (!this._hasDefaultExt) {
                if (rpath.charAt(rpath.length - 1) === "/") {
                    return yield this.passDefaultDocAsync(ctx);
                }
                return ctx.next(404);
            }
            if (rpath.charAt(rpath.length - 1) === "/") {
                return yield this.passDefaultDocAsync(ctx);
            }
            const fileName = getFileName(rpath);
            if (!fileName)
                return ctx.next(404);
            if (ctx.server.config.defaultDoc.includes(fileName))
                return ctx.next(404);
            if (http_status_1.HttpStatus.isErrorFileName(fileName /*401*/)) {
                return ctx.transferRequest((0, app_static_1.toNumber)(fileName));
            }
            const path = ctx.server.mapPath(`/${ctx.req.path}${ctx.server.config.defaultExt}`);
            const status = yield this._fileInfo.existsAsync(path);
            if (ctx.isDisposed)
                return;
            if (status.exists)
                return ctx.res.render(ctx, status.url);
            return ctx.next(404);
        });
    }
    /**
     * Processes a GET request by trying, in order, an exact route handler, a parameterized route, template
     * rendering, mime-type file serving and default documents, responding 404 when none apply.
     *
     * @param ctx Current request context.
     * @returns A promise that resolves when the request has been handled.
     */
    processGetAsync(ctx) {
        return __awaiter(this, void 0, void 0, function* () {
            const handlerAsync = this._routeTable.get.get(ctx.path);
            if (handlerAsync) {
                return yield handlerAsync(ctx);
            }
            if (yield this.fireHandlerAsync(ctx))
                return;
            if (ctx.extension) {
                if (this._hasDefaultExt
                    && ctx.server.config.defaultExt === `.${ctx.extension}`) {
                    return ctx.next(404);
                }
                if (ctx.server.config.template.ext.indexOf(ctx.extension) > -1) {
                    return ctx.res.render(ctx, ctx.server.mapPath(ctx.req.path));
                }
                if (ctx.server.config.mimeType.indexOf(ctx.extension) > -1) {
                    // awaited so a failure reaches the caller instead of becoming an unhandled rejection
                    return yield this.httpMimeHandler.renderAsync(ctx);
                }
                return ctx.next(404, true);
            }
            return yield this.sendDefaultDocAsync(ctx);
        });
    }
    /**
     * Processes a POST request using an exact route handler or a parameterized route; responds 404 if none
     * matches.
     *
     * @param ctx Current request context.
     * @returns A promise that resolves when the request has been handled.
     */
    processPostAsync(ctx) {
        return __awaiter(this, void 0, void 0, function* () {
            const handlerAsync = this._routeTable.post.get(ctx.path);
            if (handlerAsync) {
                return yield handlerAsync(ctx);
            }
            if (yield this.fireHandlerAsync(ctx))
                return;
            return ctx.next(404);
        });
    }
    /**
     * Dispatches a request: uses an exact any-route handler if present, otherwise delegates to GET or POST
     * processing by method, and responds 404 for other methods.
     *
     * @param ctx Current request context.
     * @returns A promise that resolves when the request has been handled.
     */
    processAny(ctx) {
        return __awaiter(this, void 0, void 0, function* () {
            const handlerAsync = this._routeTable.any.get(ctx.path);
            if (handlerAsync) {
                return yield handlerAsync(ctx);
            }
            if (ctx.req.method === "POST")
                return yield this.processPostAsync(ctx);
            if (ctx.req.method === "GET")
                return yield this.processGetAsync(ctx);
            return ctx.next(404);
        });
    }
    /**
     * Removes the route registered for the given path from the any, post or get table (first match found)
     * and from the parameterized router.
     *
     * @param path Route path to remove.
     * @returns True if a route was removed, false if none was registered.
     */
    remove(path) {
        let found = 0;
        if (this._routeTable.any.delete(path)) {
            found++;
        }
        else if (this._routeTable.post.delete(path)) {
            found++;
        }
        else if (this._routeTable.get.delete(path)) {
            found++;
        }
        if (found === 0)
            return false;
        const index = this._routeTable.router.findIndex(r => r.route === path);
        if (index > -1) {
            this._routeTable.router.splice(index, 1);
        }
        return true;
    }
    /**
     * Sorts the parameterized route list in place by ascending route length.
     */
    sort() {
        return this._routeTable.router = this._routeTable.router.sort((a, b) => {
            return a.route.length - b.route.length;
        }), void 0;
    }
}
exports.Controller = Controller;
//# sourceMappingURL=app-controller.js.map