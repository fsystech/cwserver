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
Object.defineProperty(exports, "__esModule", { value: true });
exports.Context = void 0;
// 6:01 PM 2/7/2026
// by rajib chy
const app_util_1 = require("./app-util");
const http_status_code_1 = require("./http-status-code");
class Context {
    /**
     * Indicates whether this context can no longer be used. Sent headers do not dispose a context:
     * a streaming handler keeps calling `write()` after the first chunk.
     *
     * @returns True if dispose has been called or the response is closed.
     */
    get isDisposed() {
        return !this._res || !this._res.isAlive;
    }
    /**
     * Gets the response object for this context.
     *
     * @returns The response.
     */
    get res() {
        return this._res;
    }
    /**
     * Gets the request object for this context.
     *
     * @returns The request.
     */
    get req() {
        return this._req;
    }
    /**
     * Gets the session of the underlying request.
     *
     * @returns The current session.
     */
    get session() {
        return this._req.session;
    }
    /**
     * Gets the server instance that owns this context.
     *
     * @returns The server.
     */
    get server() {
        return this._server;
    }
    /**
     * Gets the callback that continues request processing; returns a no-op function if the context is
     * disposed or no callback was set.
     *
     * With a render function, the callback is built here on each access and never stored. Storing a new
     * function on every context keeps finished requests alive through several garbage collections, which
     * doubles the young generation and lengthens GC pauses.
     *
     * @returns The next handler function.
     */
    get next() {
        if (!this.isDisposed && this._next) {
            const next = this._next, render = this._render;
            if (!render)
                return next;
            return (code, transfer) => {
                if (this.isDisposed) {
                    console.warn('Warning: `context already disposed`. Cannot access disposed object.');
                    return;
                }
                return render(code, this, next, transfer);
            };
        }
        return (code, transfer) => {
            if (this.isDisposed)
                return;
            // Unreachable....
        };
    }
    /**
     * Sets the callback that continues request processing. It replaces the render function, if any.
     *
     * @param val The next handler.
     */
    set next(val) {
        this._next = val;
        this._render = undefined;
    }
    /**
     * Creates a context bound to a server, request and response, with empty path, root, extension and
     * error state.
     *
     * @param server Owning server instance.
     * @param req Incoming request.
     * @param res Outgoing response.
     * @param next Callback that continues request processing.
     * @param render Shared function that handles `ctx.next()` calls; without it, `next` is called directly.
     */
    constructor(server, req, res, next, render) {
        this.error = undefined;
        this.errorPage = "";
        this.errorCode = 0;
        this.path = "";
        this.extension = "";
        this.root = "";
        this._res = res;
        this._req = req;
        this._server = server;
        this._next = next;
        this._render = render;
    }
    /**
     * Records an error for this context on the server; does nothing if the context is disposed.
     *
     * @param err The error to record.
     */
    addError(err) {
        if (!this.isDisposed) {
            this._server.addError(this, err);
        }
    }
    /**
     * Records the error on the server and transfers the request to the 500 error handling; does nothing if
     * disposed.
     *
     * @param err The error to record and handle.
     */
    transferError(err) {
        if (!this.isDisposed) {
            this._server.addError(this, err);
            return this._server.transferRequest(this, 500);
        }
    }
    /**
     * If the context is live and headers have not been sent, transfers the request on error, otherwise
     * calls next, transferring any error it throws.
     *
     * @param err Error from a previous operation, if any.
     * @param next Callback to run when there is no error.
     */
    handleError(err, next) {
        if (!this.isDisposed && !this._res.headersSent) {
            if (app_util_1.Util.isError(err)) {
                return this.transferError(err);
            }
            try {
                return next();
            }
            catch (e) {
                return this.transferError(e);
            }
        }
        // Nothing to do, context destroyed or response header already been sent
    }
    /**
     * Sends the body as a JSON response, compressed with the encoding the client accepts; does nothing if
     * disposed.
     *
     * @param body Object to serialize as JSON.
     */
    json(body) {
        if (this.isDisposed)
            return;
        this._res.json(body, this._req.acceptEncoding());
    }
    /**
     * Sends a JSON response based on the server's debug mode.
     *
     * When debug mode is enabled, the diagnostic payload is returned.
     * Otherwise, the original payload is returned to prevent the
     * exposure of internal diagnostic information.
     *
     * The response encoding is negotiated using the request's
     * accepted encoding preferences.
     *
     * No response is sent if the current context has been disposed.
     *
     * @param debug The diagnostic payload returned in debug mode.
     * @param original The standard payload returned when debug mode is disabled.
     */
    jsonIfDebug(debug, original) {
        if (this.isDisposed)
            return;
        const encoding = this._req.acceptEncoding();
        if (this._server.isDebug) {
            return this._res.json(debug, encoding);
        }
        return this._res.json(original, encoding);
    }
    /**
     * Sends a Bad Request response with optional diagnostic information.
     *
     * In debug mode:
     * - Returns HTTP 204 (No Content) when no body is provided.
     * - Sends the supplied body directly when it is a string.
     * - Serializes the supplied body as JSON when it is an object.
     *
     * In production mode, returns a generic HTTP 400 (Bad Request)
     * response without exposing internal error or diagnostic details.
     *
     * No response is sent if the current context has been disposed.
     *
     * @param body Optional diagnostic message or structured error object.
     * Ignored when debug mode is disabled.
     * @returns void
     */
    sendBadRequest(body) {
        if (this.isDisposed)
            return;
        if (this._server.isDebug) {
            if (!body) {
                return this._res.status(204).type("text").send(http_status_code_1.HttpStatusCode[204]);
            }
            if (typeof (body) === "string") {
                return this._res.send(body);
            }
            return this.json(body);
        }
        return this._res.status(400).type("text").send(http_status_code_1.HttpStatusCode[400]);
    }
    /**
     * Sends a 302 redirect to the given URL; does nothing if disposed.
     *
     * @param url Target URL.
     * @param force If true, prevents caching of the redirect.
     */
    redirect(url, force) {
        if (!this.isDisposed) {
            this._res.status(302).redirect(url, force);
        }
    }
    /**
     * Writes a chunk to the response stream without ending it; does nothing if disposed.
     *
     * @param chunk Data to write.
     */
    write(chunk) {
        if (!this.isDisposed) {
            return this._res.write(chunk), void 0;
        }
    }
    /**
     * Transfers the request to another path or error status handled by the server; does nothing if
     * disposed.
     *
     * @param path Target path, or numeric status code.
     */
    transferRequest(path) {
        if (!this.isDisposed) {
            return this._server.transferRequest(this, path);
        }
    }
    /**
     * Expires the session cookie and clears the session on the server; does nothing if disposed.
     *
     * @returns This context, for chaining.
     */
    signOut() {
        if (!this.isDisposed) {
            this._res.cookie(this._server.config.session.cookie, "", {
                expires: -1
            });
            this._server.onClearSession(this);
        }
        return this;
    }
    /**
     * Creates a session for the user on the server; does nothing if disposed.
     *
     * @param loginId User login identifier.
     * @param roleId User role identifier.
     * @param userData Additional data to store in the session.
     * @returns This context, for chaining.
     */
    setSession(loginId, roleId, userData) {
        if (!this.isDisposed) {
            this._server.setSession(this, loginId, roleId, userData);
        }
        return this;
    }
    /**
     * Disposes the context: marks it disposed, disposes the response and request and clears all
     * references. Safe to call repeatedly.
     *
     * @returns The request id if disposed now, or undefined if it was already disposed.
     */
    dispose() {
        if (!this._res)
            return;
        this._next = null;
        this._render = null;
        const id = this._req.id;
        this._res.dispose();
        this._req.dispose();
        this._server = null;
        this.path = null;
        this._res = null;
        this._req = null;
        this.extension = null;
        this.root = null;
        this.servedFrom = null;
        this.error = null;
        return id;
    }
}
exports.Context = Context;
//# sourceMappingURL=context.js.map