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

// 3:56 PM 5/9/2020
// by rajib chy
export * as fsw from './lib/fsw';
export { Util } from './lib/app-util';
export { parseCookie } from './lib/help';
export { type IContext } from './lib/context';
export { Streamer } from './lib/web-streamer';
export { initilizeServer } from './lib/server';
export { Encryption } from './lib/encryption';
export { HttpCache } from './lib/http-cache';
export { registerView } from './lib/app-view';
export type { IRequest } from './lib/request';
export { HttpMimeHandler } from './lib/http-mime';
export type { IRequestParam } from './lib/app-router';
export type { IController } from './lib/app-controller';
export { socketInitilizer, wsClient } from './lib/ws';
export { type ISession, Session } from './lib/session';
export { createProjectTemplate } from './lib/project-template';
export { getBodyParser } from './lib/body-parser';
export { default as defaultHeaders } from './lib/default-headers';
export { getMimeType, setMimeType } from './lib/http-mime-types';
export { UploadFileInfo, type IBodyParser } from './lib/body-parser';
export { type IPostedFileInfo } from './lib/posted-file-info';
export type { IResponse } from './lib/response';
export { HttpStatusCode } from './lib/http-status-code';
export type { CompressionType } from './lib/app-global';
export { getClientIp, getPeerIp, parseIp, setTrustProxy, getTrustProxy, type TrustProxyMode } from './lib/network-utils';
export type { IoResult, QResult, QueryResult } from './lib/db-type';
export { ConsoleColor, Logger, ShadowLogger, LogTime } from './lib/logger';
export { type ICwServer, SessionSecurity, ServerEncryption } from './lib/server';
export { App, type IApplication, readAppVersion, appVersion } from './lib/server-core';
export type { IWsClientInfo, ICwSocketServer, ICwSocketInfo, IOSocket } from './lib/ws';
export { type IFileInfoCacheHandler, FileInfoCacheHandler, FileDescription, type IFileDescription } from './lib/file-info';
export { safeJsonStringify, normalizeFormPayload, safeJsonParse } from './lib/form-sanitize';
export type { ICwDatabaseType } from './lib/db-type';
export type { IServerConfig } from './lib/server';
export type { createWriteStream } from './lib/fs-compat';