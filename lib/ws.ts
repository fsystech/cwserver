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

// 9:19 PM 5/8/2020
// by rajib chy
import { Encryption } from './encryption';
import { ICwServer } from './server';
import { Util } from './app-util';
import { EventEmitter } from 'node:events';
import { Server } from 'node:http';
import type { ISession } from './session';
/** [socket.io blueprint] */
export interface IOSocket extends EventEmitter {
    nsp: object;
    server: object;
    adapter: object;
    id: string;
    request: { session: ISession, headers: any };
    client: object;
    conn: object;
    rooms: { [id: string]: string };
    connected: boolean;
    disconnected: boolean;
    handshake: any;
    json: IOSocket;
    volatile: IOSocket;
    broadcast: IOSocket;
    to(room: string): IOSocket;
    in(room: string): IOSocket;
    use(fn: (packet: any[], next: (err?: any) => void) => void): IOSocket;
    send(...args: any[]): IOSocket;
    write(...args: any[]): IOSocket;
    join(name: string | string[], fn?: (err?: any) => void): IOSocket;
    leave(name: string, fn?: () => void): IOSocket;
    leaveAll(): void;
    disconnect(close?: boolean): IOSocket;
    listeners(event: string): (() => void)[];
    compress(compress: boolean): IOSocket;
    error(err: any): void;
}
interface Namespace {
    _path: string;
    close(...args: any[]): void;
    use(fn: (socket: IOSocket, fn: (err?: any) => void) => void): Namespace;
    on(event: 'connect', listener: (socket: IOSocket) => void): Namespace;
    on(event: 'connection', listener: (socket: IOSocket) => void): this;
}
type ioServer = (server: any, opt: { path?: string, pingTimeout?: number, cookie?: boolean }) => Namespace;
/** [/socket.io blueprint] */
export interface IWsClientInfo {
    on(ev: 'getClient', handler: IWsClient): void;
    on(ev: 'disConnected' | 'connected', handler: IEvtHandler): void;
    on(ev: 'beforeInitiateConnection', handler: IWsNext): void;
    emit(ev: 'disConnected' | 'connected' | 'beforeInitiateConnection', me: ICwSocketInfo, wsServer: ICwSocketServer): void;
    getServerEvent(): { [x: string]: any; } | void;
    beforeInitiateConnection: IWsNext;
    client: IWsClient;
}
export interface ICwSocketInfo {
    token: string;
    loginId?: string;
    hash?: string;
    socketId: string;
    iCwner: boolean;
    isAuthenticated: boolean;
    isReconnectd: boolean;
    group?: string;
    roleId: string;
    readonly socket: IOSocket;
    sendMsg(method: string, data: any): void;
}
export interface ICwSocketServer {
    readonly clients: ICwSocketInfo[];
    isActiveSocket(token: string): boolean;
    getOwners(group?: string): ICwSocketInfo[];
    exists(hash: string): boolean;
    findByHash(hash: string): ICwSocketInfo[];
    findByLogin(loginId: string): ICwSocketInfo[];
    findByRoleId(roleId: string): ICwSocketInfo[];
    findByToken(token: string): ICwSocketInfo[];
    toList(sockets: ICwSocketInfo[]): { [x: string]: any; }[];
    getClientByExceptHash(exceptHash: string, group?: string): ICwSocketInfo[];
    getClientByExceptLogin(exceptLoginId: string, group?: string): ICwSocketInfo[];
    getClientByExceptToken(token: string, group?: string): ICwSocketInfo[];
    getSocket(token: string): ICwSocketInfo | void;
    removeSocket(token: string): boolean;
    sendMsg(token: string, method: string, data?: any): boolean;
}
type IEvtHandler = (me: ICwSocketInfo, wsServer: ICwSocketServer) => void;
type IWsNext = (session: ISession, socket: IOSocket) => void | boolean;
type IWsClient = (me: ICwSocketInfo, session: ISession, CwSocket: ICwSocketServer, server: ICwServer) => { [x: string]: any; };
class WsClientInfo implements IWsClientInfo {
    public beforeInitiateConnection: IWsNext = Object.create(null);
    public client: IWsClient = Object.create(null);
    public event: { [id: string]: any } = {};
    /**
     * Invokes the registered getClient handler and returns its result when it is an object.
     *
     * @returns The object returned by the getClient handler, or undefined if the result is not an object.
     */
    public getServerEvent(): { [x: string]: any; } | void {
        const obj = this.event.getClient();
        if (obj instanceof Object) {
            return obj;
        }
    }
    /**
     * Registers an event handler. getClient also sets the client handler, and beforeInitiateConnection
     * sets the pre-connection hook; other names are stored as events.
     *
     * @param ev Event name, such as getClient, beforeInitiateConnection, connected or disConnected.
     * @param handler Handler function for the event.
     */
    public on(ev: string, handler: any): void {
        if (ev === "getClient") {
            this.event[ev] = handler;
            return this.client = handler, void 0;
        }
        if (ev === 'beforeInitiateConnection') {
            return this.beforeInitiateConnection = handler, void 0;
        }
        this.event[ev] = handler;
        return void 0;
    }
    /**
     * Calls the handler registered for the event, if any, passing the socket info and socket server.
     *
     * @param ev Name of the event to emit.
     * @param me Socket info of the client the event relates to.
     * @param wsServer Socket server instance passed to the handler.
     * @returns Whatever the handler returns (nothing when no handler is registered).
     */
    public emit(ev: string, me: ICwSocketInfo, wsServer: ICwSocketServer): void {
        if (this.event[ev]) {
            return this.event[ev](me, wsServer);
        }
    }
}
/**
 * Creates a new object used to register web socket event handlers for the server.
 *
 * @returns A new web socket client info instance.
 */
export function wsClient(): IWsClientInfo {
    return new WsClientInfo();
}
class CwSocketServer implements ICwSocketServer {
    _server: ICwServer;
    _wsClients: IWsClientInfo;
    implimented: boolean;
    _clients: ICwSocketInfo[];
    /**
     * Gets the list of currently connected socket clients.
     *
     * @returns Array of socket info objects.
     */
    public get clients() {
        return this._clients;
    }
    connected: boolean;
    /**
     * Creates a socket server wrapper that tracks connected clients.
     *
     * @param server The cwserver instance the socket server belongs to.
     * @param wsClientInfo Registered event handlers for socket clients.
     */
    constructor(server: ICwServer, wsClientInfo: IWsClientInfo) {
        this.implimented = false; this._clients = [];
        this.connected = false;
        this._server = server; this._wsClients = wsClientInfo;
    }
    /**
     * Checks whether a socket with the given token is currently connected.
     *
     * @param token Socket token to look for.
     * @returns True if a client with the token exists.
     */
    isActiveSocket(token: string): boolean {
        return this._clients.some(soc => soc.token === token);
    }
    /**
     * Checks whether any connected socket has the given hash.
     *
     * @param hash Hash (MD5 of the login id) to look for.
     * @returns True if at least one client has the hash.
     */
    exists(hash: string): boolean {
        return this._clients.some(soc => soc.hash === hash);
    }
    /**
     * Gets the sockets flagged as owners, optionally limited to a group.
     *
     * @param group Optional group name to filter by.
     * @returns Array of matching owner socket infos.
     */
    getOwners(group?: string): ICwSocketInfo[] {
        return group ? this._clients.filter(soc => soc.iCwner === true && soc.group === group) : this._clients.filter(soc => soc.iCwner === true);
    }
    /**
     * Finds all connected sockets with the given hash.
     *
     * @param hash Hash to match.
     * @returns Array of matching socket infos.
     */
    findByHash(hash: string): ICwSocketInfo[] {
        return this._clients.filter(soc => soc.hash === hash);
    }
    /**
     * Finds all connected sockets for the given login id.
     *
     * @param loginId Login id to match.
     * @returns Array of matching socket infos.
     */
    findByLogin(loginId: string): ICwSocketInfo[] {
        return this._clients.filter(soc => soc.loginId === loginId);
    }
    /**
     * Finds all connected sockets for the given role id.
     *
     * @param roleId Role id to match.
     * @returns Array of matching socket infos.
     */
    findByRoleId(roleId: string): ICwSocketInfo[] {
        return this._clients.filter(soc => soc.roleId === roleId);
    }
    /**
     * Finds connected sockets with the given token.
     *
     * @param token Socket token to match.
     * @returns Array of matching socket infos.
     */
    findByToken(token: string): ICwSocketInfo[] {
        return this._clients.filter(soc => soc.token === token);
    }
    /**
     * Converts socket infos to plain objects containing only token, hash and login id.
     *
     * @param clients Socket infos to convert.
     * @returns Array of simple objects; empty when no clients are given.
     */
    toList(clients: ICwSocketInfo[]): { [x: string]: any; }[] {
        const list: { [x: string]: any; }[] = [];
        if (clients.length === 0) {
            return list;
        }
        clients.forEach((a) => {
            list.push({
                token: a.token, hash: a.hash, loginId: a.loginId
            });
        });
        return list;
    }
    /**
     * Gets all connected sockets except those with the given hash, optionally limited to a group.
     *
     * @param exceptHash Hash to exclude.
     * @param group Optional group name to filter by.
     * @returns Array of matching socket infos.
     */
    getClientByExceptHash(exceptHash: string, group?: string): ICwSocketInfo[] {
        return !group ? this._clients.filter(
            soc => soc.hash !== exceptHash
        ) : this._clients.filter(
            soc => soc.hash !== exceptHash && soc.group === group
        );
    }
    /**
     * Gets all connected sockets except those with the given login id, optionally limited to a group.
     *
     * @param exceptLoginId Login id to exclude.
     * @param group Optional group name to filter by.
     * @returns Array of matching socket infos.
     */
    getClientByExceptLogin(exceptLoginId: string, group?: string): ICwSocketInfo[] {
        return !group ? this._clients.filter(
            soc => soc.loginId !== exceptLoginId
        ) : this._clients.filter(
            soc => soc.loginId !== exceptLoginId && soc.group === group
        );
    }
    /**
     * Gets all connected sockets except the one with the given token, optionally limited to a group.
     *
     * @param token Token to exclude.
     * @param group Optional group name to filter by.
     * @returns Array of matching socket infos.
     */
    getClientByExceptToken(token: string, group?: string): ICwSocketInfo[] {
        return !group ? this._clients.filter(
            soc => soc.token !== token
        ) : this._clients.filter(
            soc => soc.token !== token && soc.group === group
        );
    }
    /**
     * Looks up a connected socket by token.
     *
     * @param token Socket token to find.
     * @returns The matching socket info, or undefined if none is found.
     */
    getSocket(token: string): ICwSocketInfo | void {
        return this._clients.find(soc => soc.token === token);
    }
    /**
     * Removes the socket with the given token from the tracked client list.
     *
     * @param token Token of the socket to remove.
     * @returns True if a client was removed, false if none matched.
     */
    removeSocket(token: string): boolean {
        const index: number = this._clients.findIndex((soc: ICwSocketInfo) => {
            return soc.token === token;
        });
        if (index < 0) return false;
        this._clients.splice(index, 1);
        return true;
    }
    /**
     * Sends a message to the socket with the given token by emitting the method event on it.
     *
     * @param token Token of the target socket.
     * @param method Event name to emit on the socket.
     * @param data Optional payload sent with the event.
     * @returns True if the socket was found and the message sent, false otherwise.
     */
    sendMsg(token: string, method: string, data?: any): boolean {
        const soc: ICwSocketInfo | void = this.getSocket(token);
        if (!soc) return false;
        return soc.sendMsg(method, data), true;
    }
    /**
     * Attaches socket.io to the HTTP server once: sets up session parsing and the pre-connection hook,
     * tracks connecting clients, registers client event handlers, and emits connected and disConnected
     * events. Closes socket.io when the server shuts down.
     *
     * @param ioserver The socket.io server factory function.
     * @param httpServer HTTP server to attach socket.io to.
     * @returns True if initialized, false if it was already initialized.
     */
    create(ioserver: ioServer, httpServer: Server): boolean {
        if (this.implimented) return false;
        this.implimented = true;
        const io = ioserver(httpServer, {
            path: this._server.config.socketPath,
            pingTimeout: (1000 * 5),
            cookie: true
        });
        this._server.on("shutdown", (): void => {
            io.close();
        });
        if (!this._server.config.socketPath) {
            this._server.config.socketPath = io._path;
        }
        // Every path must call next(): a handshake that is never settled stays open and holds
        // its resources. Anything but a true result from the hook (false, nothing, a throw)
        // refuses the connection; socket.io sends the client a connect_error and closes it.
        io.use((socket: IOSocket, next: (err?: any) => void): void => {
            let allowed: boolean | void;
            try {
                socket.request.session = this._server.parseSession(socket.request.headers, socket.request.headers.cookie);
                allowed = this._wsClients.beforeInitiateConnection(socket.request.session, socket);
            } catch (e) {
                return next(new Error("Connection refused"));
            }
            if (allowed) {
                return next();
            }
            return next(new Error("Connection refused"));
        });
        return io.on("connect", (socket: IOSocket): void => {
            this.connected = socket.connected;
        }).on('connection', (socket: IOSocket): void => {
            const _me: ICwSocketInfo = ((): ICwSocketInfo => {
                const socketInfo: ICwSocketInfo = {
                    token: Util.UUID(),
                    loginId: socket.request.session.loginId,
                    hash: void 0,
                    socketId: socket.id,
                    isAuthenticated: socket.request.session.isAuthenticated,
                    iCwner: false,
                    group: void 0,
                    isReconnectd: false,
                    roleId: "_INVALID_",
                    /**
                     * Gets the underlying socket.io socket of this client.
                     *
                     * @returns The socket.io socket object.
                     */
                    get socket() { return socket; },
                    sendMsg: (method: string, data: any): void => {
                        return socket.emit(method, data), void 0;
                    },
                };
                if (socket.request.session.isAuthenticated) {
                    socketInfo.hash = Encryption.toMd5(socket.request.session.loginId);
                    socketInfo.roleId = socket.request.session.roleId;
                }
                this._clients.push(socketInfo);
                return socketInfo;
            })();
            socket.on('disconnect', (...args: any[]): void => {
                /*if ( this.removeSocket( _me.token ) ) {
                    this._wsClients.emit( "disConnected", _me, this );
                }*/
                this.removeSocket(_me.token);
                this._wsClients.emit("disConnected", _me, this);
                return void 0;
            });
            const client = this._wsClients.client(_me, socket.request.session, this, this._server);
            for (const method in client) {
                socket.on(method, client[method]);
            }
            return this._wsClients.emit("connected", _me, this), void 0;
        }), true;
    }
}
/**
 * If you want to use it you've to install socket.io
 * const ws = socketInitilizer( server, SocketClient() );
 * ws.create( require( "socket.io" ), app.httpServer );
 */
export function socketInitilizer(server: ICwServer, wsClientInfo: IWsClientInfo): {
    readonly isConnectd: boolean;
    readonly wsEvent: { [x: string]: any; } | void;
    readonly create: (ioserver: any, httpServer: Server) => boolean;
    readonly wsServer: ICwSocketServer;
} {
    if (typeof (wsClientInfo.client) !== "function") {
        throw new Error("`getClient` event did not registered...");
    }
    if (typeof (wsClientInfo.beforeInitiateConnection) !== "function") {
        throw new Error("`beforeInitiateConnection` event did not registered...");
    }
    let _wsEvent: { [x: string]: any; } | void = void 0;
    const _ws: CwSocketServer = new CwSocketServer(server, wsClientInfo);
    return {
        /**
         * Gets the socket server that manages connected clients.
         *
         * @returns The socket server instance.
         */
        get wsServer() {
            return _ws;
        },
        /**
         * Indicates whether the socket server has been initialized through create.
         *
         * @returns True once create has been called.
         */
        get isConnectd(): boolean {
            return _ws.implimented;
        },
        /**
         * Gets the server event object provided by the getClient handler, caching it after the first read.
         *
         * @returns The event object, or undefined when unavailable.
         */
        get wsEvent(): { [x: string]: any; } | void {
            return _wsEvent ? _wsEvent : (_wsEvent = wsClientInfo.getServerEvent(), _wsEvent);
        },
        /**
         * Initializes socket.io on the given HTTP server by delegating to the socket server.
         *
         * @param ioserver The socket.io server factory function.
         * @param httpServer HTTP server to attach socket.io to.
         * @returns True if initialized, false if it was already initialized.
         */
        create(ioserver: any, httpServer: Server): boolean {
            return _ws.create(ioserver, httpServer);
        }
    };
}
