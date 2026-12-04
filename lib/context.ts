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

// 6:01 PM 2/7/2026
// by rajib chy

import { Util } from "./app-util";
import type { IResponse } from "./response";
import type { IRequest } from "./request";
import type { ICwServer } from "./server";
import type { ISession } from "./session";
import { HttpStatusCode } from "./http-status-code";

/**
 * Callback used to continue request processing.
 *
 * @param {number} [code]
 * Optional HTTP status code associated with the continuation.
 *
 * @param {boolean} [transfer]
 * Indicates whether request processing should be transferred to another
 * route or handler.
 */
type CtxNext = (code?: number | undefined, transfer?: boolean) => void;

/**
 * Represents the execution context of a single HTTP request.
 *
 * An `IContext` instance encapsulates all information and services associated
 * with processing an incoming request, including the request, response,
 * session, routing information, server instance, and request lifecycle state.
 *
 * The context is created when a request is received and remains valid until
 * request processing completes or the connection is terminated. Once the
 * context is disposed, its associated resources are released and no further
 * operations should be performed using the instance.
 *
 * Typical responsibilities include:
 * - Accessing the current HTTP request and response.
 * - Reading and updating session information.
 * - Performing internal request transfers and redirects.
 * - Writing response data.
 * - Recording and propagating application errors.
 * - Managing request lifecycle and cleanup.
 *
 * An `IContext` instance is intended to represent exactly one HTTP request
 * and must not be shared between concurrent requests.
 */
export interface IContext {
    /**
     * Indicates whether this request context has been disposed.
     *
     * Once `true`, the request has completed and its associated resources have
     * been released. No further operations should be performed using this
     * context, and the underlying request/response connection is considered
     * closed for this request.
     */
    readonly isDisposed: boolean;

    /**
     * Optional error message associated with the current request.
     */
    error?: string;

    /**
     * Path to the error page used when rendering error responses.
     */
    errorPage: string;

    /**
     * HTTP status code associated with the current error.
     */
    errorCode: number;

    /**
     * The HTTP response associated with the current request.
     */
    readonly res: IResponse;

    /**
     * The HTTP request associated with the current context.
     */
    readonly req: IRequest;

    /**
     * The normalized request path.
     */
    path: string;

    /**
     * The file extension extracted from the request path, if present.
     */
    extension: string;

    /**
     * The application's root directory used for resolving resources.
     */
    root: string;

    /**
     * The authenticated session associated with the current request.
     *
     * If no authenticated session exists, this property represents the current
     * session state as provided by the server.
     */
    readonly session: ISession;

    /**
     * Identifies the resource or route from which the request was served.
     */
    servedFrom?: string;

    /**
     * The server instance responsible for processing this request.
     */
    readonly server: ICwServer;

    /**
     * Processes the specified HTTP status code and renders the
     * corresponding response when required.
     *
     * In non-debug API mode, HTTP error responses are terminated
     * without rendering an error page or exposing internal details.
     *
     * @param code HTTP status code. If omitted or 200, no action is taken.
     * @param transfer Indicates whether response processing should be transferred.
     * @returns The result of the response rendering operation, if applicable.
     */
    next: CtxNext;

    /**
     * Redirects the client to the specified URL.
     *
     * Sends an HTTP 302 (Found) redirect response by setting the `Location`
     * header and ending the response. If the context has already been disposed,
     * no action is performed.
     *
     * When `force` is `true`, cache-control headers are applied to prevent the
     * redirect response from being cached.
     *
     * @param {string} url
     * The destination URL.
     *
     * @param {boolean} [force]
     * If `true`, applies a no-cache policy before issuing the redirect.
     *
     * @returns {void}
     */
    redirect(url: string, force?: boolean): void;

    /**
     * Internally transfers the current request to another route or handler.
     *
     * Unlike an HTTP redirect, this operation is performed entirely on the server
     * and does not instruct the client to issue a new request. The original
     * request context is preserved during the transfer.
     *
     * If the context has already been disposed, no action is performed.
     *
     * @param {string | number} path
     * The destination route, path, or application-defined route identifier.
     *
     * @returns {void}
     */
    transferRequest(toPath: string | number): void;

    /**
     * Writes a chunk of data to the response stream without ending the response.
     *
     * This method forwards the supplied data to the underlying response object.
     * The caller is responsible for invoking `end()` when all response data has
     * been written. If the context has already been disposed, no action is
     * performed.
     *
     * @param {Buffer | string | number | boolean | { [key: string]: any }} chunk
     * The data to write to the response. The supported types are determined by
     * the underlying response implementation.
     *
     * @returns {void}
     */
    write(chunk: Buffer | string | number | boolean | { [key: string]: any }): void;

    /**
     * Sends a JSON response to the client.
     *
     * @remarks
     * The response is automatically compressed using the best algorithm
     * accepted by the client, as determined by
     * {@link Request.acceptEncoding}. If this context has already been
     * disposed, the call is ignored.
     *
     * @param body - The JSON-serializable object to send in the response.
     */
    json(body: Record<string, any>): void;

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
    sendBadRequest(body?: Record<string, any> | string): void;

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
    jsonIfDebug(debug: Record<string, string>, original: Record<string, any>): void;

    /**
     * Records an error for the current request context.
     *
     * The error is forwarded to the server's error handling pipeline for
     * logging, monitoring, or other application-defined processing. If the
     * context has already been disposed, the error is ignored.
     *
     * @param {NodeJS.ErrnoException | Error} err
     * The error to record.
     *
     * @returns {void}
     */
    addError(err: NodeJS.ErrnoException | Error): void;

    /**
     * Transfers the current request to another route or handler.
     *
     * The request is internally rerouted without requiring the client to issue
     * a new HTTP request. If the context has already been disposed, no action is
     * performed.
     *
     * @param {string | number} path
     * The destination route, path, or application-defined route identifier to
     * which the request should be transferred.
     *
     * @returns {void}
     */
    transferError(err: NodeJS.ErrnoException | Error): void;

    /**
     * Handles an error-aware execution flow for the current request context.
     *
     * If a valid error is supplied, it is immediately forwarded to the server's
     * error handling pipeline. Otherwise, the specified callback is executed
     * within a `try...catch` block, and any exception it throws is also forwarded
     * for centralized error handling.
     *
     * No action is taken if the context has already been disposed or the response
     * headers have already been sent.
     *
     * @param {NodeJS.ErrnoException | Error | null | undefined} err
     * An existing error to handle. If `null` or `undefined`, the callback is
     * executed instead.
     *
     * @param {() => void} next
     * The operation to execute when no error is present.
     *
     * @returns {void}
     */
    handleError(err: NodeJS.ErrnoException | Error | null | undefined, next: () => void): void;

    /**
     * Creates or updates the authenticated session associated with the current
     * request context.
     *
     * The session is initialized with the specified login identifier, role
     * identifier, and application-defined user data. If the context has already
     * been disposed, this method has no effect.
     *
     * @param {string} loginId
     * Unique identifier of the authenticated user.
     *
     * @param {string} roleId
     * Identifier of the user's role or permission group.
     *
     * @param {any} userData
     * Application-specific data to associate with the session.
     *
     * @returns {IContext}
     * The current context instance for method chaining.
     */
    setSession(loginId: string, roleId: string, userData: any): IContext;

    /**
     * Signs out the current user and clears the associated session.
     *
     * This method expires the session cookie on the client and invokes the
     * server's session cleanup handler. If the context has already been disposed,
     * no action is performed.
     *
     * @returns {IContext}
     * The current context instance for method chaining.
     */
    signOut(): IContext;

    /**
     * Disposes this request context and releases all associated resources.
     *
     * This method is idempotent; calling it more than once has no effect.
     * During disposal, the associated request and response objects are disposed,
     * internal references are cleared to facilitate garbage collection, and the
     * context is marked as disposed.
     *
     * Before the context is released, the unique request identifier is captured
     * and returned to the caller.
     *
     * @returns {string | void}
     * The unique request identifier if the context was successfully disposed;
     * otherwise, `undefined` if the context had already been disposed.
     */
    dispose(): string | void;
}

export class Context implements IContext {
    private _isDisposed: boolean = false;
    /**
     * Indicates whether this context has been disposed.
     *
     * @returns True if dispose has been called.
     */
    public get isDisposed(): boolean {
        return this._isDisposed;
    }
    public error: string = undefined;
    public errorPage: string = "";
    public errorCode: number = 0;
    private _res: IResponse;
    private _req: IRequest;
    /**
     * Gets the response object for this context.
     *
     * @returns The response.
     */
    public get res(): IResponse {
        return this._res;
    }
    /**
     * Gets the request object for this context.
     *
     * @returns The request.
     */
    public get req(): IRequest {
        return this._req;
    }
    public path: string = "";
    public extension: string = "";
    public root: string = "";
    /**
     * Gets the session of the underlying request.
     *
     * @returns The current session.
     */
    public get session(): ISession {
        return this._req.session;
    }
    public servedFrom?: string;
    private _server: ICwServer;
    /**
     * Gets the server instance that owns this context.
     *
     * @returns The server.
     */
    public get server(): ICwServer {
        return this._server;
    }

    private _next?: CtxNext;

    /**
     * Gets the callback that continues request processing; returns a no-op function if the context is
     * disposed or no callback was set.
     *
     * @returns The next handler function.
     */
    public get next(): CtxNext {
        if (!this._isDisposed && this._next)
            return this._next;

        return (code?: number, transfer?: boolean): void => {
            if (this._isDisposed) return;
            // Unreachable....
        };
    }

    /**
     * Sets the callback that continues request processing.
     *
     * @param val The next handler.
     */
    public set next(val: CtxNext) {
        this._next = val;
    }

    /**
     * Creates a context bound to a server, request and response, with empty path, root, extension and
     * error state.
     *
     * @param server Owning server instance.
     * @param req Incoming request.
     * @param res Outgoing response.
     */
    constructor(
        server: ICwServer,
        req: IRequest,
        res: IResponse
    ) {
        this._res = res;
        this._req = req;
        this._server = server;
    }

    /**
     * Records an error for this context on the server; does nothing if the context is disposed.
     *
     * @param err The error to record.
     */
    public addError(err: NodeJS.ErrnoException | Error): void {
        if (!this._isDisposed) {
            this._server.addError(this, err);
        }
    }

    /**
     * Records the error on the server and transfers the request to the 500 error handling; does nothing if
     * disposed.
     *
     * @param err The error to record and handle.
     */
    public transferError(err: NodeJS.ErrnoException | Error): void {
        if (!this._isDisposed) {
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
    public handleError(err: NodeJS.ErrnoException | Error | null | undefined, next: () => void): void {
        if (!this._isDisposed && !this._res.headersSent) {
            if (Util.isError(err)) {
                return this.transferError(err);
            }
            try {
                return next();
            } catch (e: any) {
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
    public json(body: Record<string, any>): void {
        if (this._isDisposed)
            return;

        this._res.json(
            body, this._req.acceptEncoding()
        );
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
    public jsonIfDebug(debug: Record<string, string>, original: Record<string, any>): void {
        if (this._isDisposed)
            return;

        const encoding = this._req.acceptEncoding();

        if (this._server.isDebug) {
            return this._res.json(
                debug, encoding
            );
        }

        return this._res.json(
            original, encoding
        );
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
    public sendBadRequest(body?: Record<string, any> | string): void {
        if (this._isDisposed)
            return;

        if (this._server.isDebug) {

            if (!body) {
                return this._res.status(204).type("text").send(HttpStatusCode[204]);
            }

            if (typeof (body) === "string") {
                return this._res.send(body);
            }

            return this.json(body);
        }

        return this._res.status(400).type("text").send(HttpStatusCode[400]);
    }
    /**
     * Sends a 302 redirect to the given URL; does nothing if disposed.
     *
     * @param url Target URL.
     * @param force If true, prevents caching of the redirect.
     */
    public redirect(url: string, force?: boolean): void {
        if (!this._isDisposed) {
            this._res.status(302).redirect(url, force);
        }
    }

    /**
     * Writes a chunk to the response stream without ending it; does nothing if disposed.
     *
     * @param chunk Data to write.
     */
    public write(chunk: Buffer | string | number | boolean | { [key: string]: any }): void {
        if (!this._isDisposed) {
            return this._res.write(chunk), void 0;
        }
    }

    /**
     * Transfers the request to another path or error status handled by the server; does nothing if
     * disposed.
     *
     * @param path Target path, or numeric status code.
     */
    public transferRequest(path: string | number): void {
        if (!this._isDisposed) {
            return this._server.transferRequest(this, path);
        }
    }

    /**
     * Expires the session cookie and clears the session on the server; does nothing if disposed.
     *
     * @returns This context, for chaining.
     */
    public signOut(): IContext {

        if (!this._isDisposed) {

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
    public setSession(loginId: string, roleId: string, userData: any): IContext {

        if (!this._isDisposed) {

            this._server.setSession(
                this, loginId, roleId, userData
            );
        }

        return this;
    }

    /**
     * Disposes the context: marks it disposed, disposes the response and request and clears all
     * references. Safe to call repeatedly.
     *
     * @returns The request id if disposed now, or undefined if it was already disposed.
     */
    public dispose(): string | void {
        if (this._isDisposed)
            return;

        this._isDisposed = true;

        this._next = null;

        const id: string = this._req.id;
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

class ContextManager {
    private _contexts: Map<string, IContext>;

    /**
     * Creates the manager with an empty context map.
     */
    constructor() {
        this._contexts = new Map();
    }

    /**
     * Disposes the context and removes it from the registry by its request id.
     *
     * @param ctx The context to dispose.
     */
    public disposeContext(ctx: IContext): void {
        const reqId = ctx.dispose();

        if (reqId) {
            this._contexts.delete(reqId);
        }

    }

    /**
     * Looks up a registered context by request id.
     *
     * @param id Request id.
     * @returns The matching context, or undefined if none.
     */
    public getMyContext(id: string): IContext | undefined {
        return this._contexts.get(id);
    }

    /**
     * Disposes and unregisters the context for the given request id, if present.
     *
     * @param id Request id.
     */
    public removeContext(id: string): void {
        const ctx = this._contexts.get(id);

        if (ctx) {
            this.disposeContext(ctx);
        }
    }

    /**
     * Gets the context for the request id, creating and registering a new one if none exists.
     *
     * @param server Owning server.
     * @param req Incoming request.
     * @param res Outgoing response.
     * @returns The existing or newly created context.
     */
    public getContext(server: ICwServer, req: IRequest, res: IResponse): IContext {
        let ctx: IContext = this._contexts.get(req.id);

        if (!ctx) {
            ctx = new Context(server, req, res);
            this._contexts.set(req.id, ctx);
        }

        return ctx;
    }

    /**
     * Instantiates a new request context, registers it in the context map by request ID, 
     * and returns the newly created instance.
     *
     * @param server Owning server instance handling the request.
     * @param req Incoming HTTP request.
     * @param res Outgoing HTTP response.
     * @returns The newly created request context.
     */
    public create(server: ICwServer, req: IRequest, res: IResponse) {
        const ctx = new Context(server, req, res);
        this._contexts.set(req.id, ctx);
        return ctx;
    }
}

class ContextManagerStatic {
    private static _instance: ContextManager = null;

    /**
     * Returns the singleton ContextManager, creating it on first call.
     *
     * @returns The shared ContextManager.
     */
    public static getInstance(): ContextManager {

        if (this._instance === null) {
            this._instance = new ContextManager();
        }

        return this._instance;
    }
}

export const _ctxManager = ContextManagerStatic.getInstance();