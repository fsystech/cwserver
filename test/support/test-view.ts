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

// 4:38 AM 5/22/2020
// by rajib chy
import expect from 'expect';
import * as path from "path";
import * as fs from "fs";
import * as fsw from '../../lib/fsw';
import {
	IRequestParam
} from '../../lib/app-router';

import { IApplication, NextFunction } from '../../lib/server-core';
import { IRequest } from '../../lib/request';
import { IResponse } from '../../lib/response';
import { parseCookie, parseUrl, escapePath } from '../../lib/help';

import { IController } from '../../lib/app-controller';
import { _ctxManager } from '../../lib/context';
import { HttpCache } from '../../lib/http-cache';

import { SocketClient, SocketErr1, SocketErr2 } from './socket-client';
import {
	ICwServer, IContext, IPostedFileInfo, UploadFileInfo, IBodyParser,
	socketInitilizer, getBodyParser, HttpCache as _HttpCache,
	HttpMimeHandler, Streamer, Encryption, SessionSecurity, Session, registerView,
	getClientIp
} from '../../index';
import { toString } from '../../lib/app-static';
import { decodeBodyBuffer } from '../../lib/body-parser';
import { assert, Util } from '../../lib/app-util';
import { shouldBeError, shouldNotError } from './assert';

const mimeHandler = new HttpMimeHandler();

expect(toString(1)).toEqual("1");
registerView(async (app: IApplication, controller: IController, server: ICwServer) => {
	app.prerequisites((req: IRequest, res: IResponse, next: NextFunction): void => {
		req.session = server.parseSession(req.headers, req.cookies);
		return next();
	});

	expect(SessionSecurity.getRemoteAddress("::1")).toEqual('127.0.0');
	fsw.mkdirSync(server.config.staticFile.tempPath, "");
	expect(parseCookie(["test"])).toBeInstanceOf(Object);
	expect(parseCookie({})).toBeInstanceOf(Object);
	app.use("/app-pass-error-to-next", (req: IRequest, res: IResponse, next: NextFunction) => {
		expect(res.isAlive).toBeTruthy();
		expect(res.isAlive).toBeTruthy();
		return next(new Error("Error Test...."));
	}).use("/app-error", (req: IRequest, res: IResponse, next: NextFunction) => {
		expect(req.session).toBeInstanceOf(Object);
		expect(parseUrl().pathname).toBeNull();
		expect(getClientIp(req)).toBeDefined();
		req.headers['x-forwarded-for'] = "127.0.0.1,127.0.0.5";
		expect(getClientIp(req)).toEqual('127.0.0.1');
		throw new Error("Application should be fire Error event");
	}).prerequisites((req: IRequest, res: IResponse, next: NextFunction): void => {
		expect(req.session).toBeInstanceOf(Object);
		return next();
	});
	expect(shouldBeError(() => { socketInitilizer(server, SocketErr1()) })).toBeInstanceOf(Error);
	expect(shouldBeError(() => { socketInitilizer(server, SocketErr2()) })).toBeInstanceOf(Error);
	const ws = socketInitilizer(server, SocketClient());
	const io = require("socket.io");
	ws.create(io, app.httpServer);
	expect(ws.create(io, app.httpServer)).toEqual(false);
	expect(ws.isConnectd).toEqual(true);
	expect(ws.wsServer).toBeDefined();
	controller.get('/ws-server-event', async (ctx: IContext, requestParam?: IRequestParam) => {
		const event = ws.wsEvent;
		expect(event).toBeInstanceOf(Object);
		ctx.res.json(ws.wsEvent || {}); ctx.next(200);
		return void 0;
	});
	controller.any("/test-head", async (ctx: IContext, requestParam?: IRequestParam) => {
		return ctx.res.status(200).send();
	});
});

registerView(async (app: IApplication, controller: IController, server: ICwServer) => {
	expect(shouldBeError(() => { mimeHandler.getMimeType("NO_EXT"); })).toBeInstanceOf(Error);
	const vDir: string = path.join(path.resolve(server.getRoot(), '..'), "/project_template/test/");
	server.addVirtualDir("/vtest", vDir, async (ctx: IContext) => {
		if (!mimeHandler.isValidExtension(ctx.extension)) return ctx.next(404);
		mimeHandler.getMimeType(ctx.extension);
		await mimeHandler.renderAsync(ctx, vDir);
	});

	expect(shouldBeError(() => {
		server.addVirtualDir("/vtest", vDir);
	})).toBeInstanceOf(Error);

	server.addVirtualDir("/test-virtual", vDir);
	server.addVirtualDir("/vtest/virtual", vDir);
	server.addVirtualDir("/vtest/virtual/test/", vDir);
	expect(shouldBeError(() => {
		app.use("/:error", (req: IRequest, res: IResponse, next: NextFunction, requestParam?: IRequestParam) => {
			//
		});
	})).toBeInstanceOf(Error);
});

registerView(async (app: IApplication, controller: IController, server: ICwServer) => {
	const streamDir = path.join(path.resolve(server.getRoot(), '..'), "/project_template/test/");
	server.addVirtualDir("/web-stream", streamDir, (ctx: IContext, requestParam?: IRequestParam): void => {
		if (ctx.server.config.liveStream.indexOf(ctx.extension) > -1) {
			return fsw.isExists(`${streamDir}/${ctx.path}`, (exists: boolean, url: string): void => {
				if (!exists) return ctx.next(404);
				const mimeType = mimeHandler.getMimeType(ctx.extension);
				return fs.stat(url, (err: NodeJS.ErrnoException | null, stats: fs.Stats) => {
					return ctx.handleError(err, () => {
						return Streamer.stream(ctx, url, mimeType, stats);
					});
				});
			});
		}
		return ctx.next(404);
	});

	server.addVirtualDir("/static-file", streamDir, async (ctx: IContext) => {
		await mimeHandler.renderAsync(ctx, streamDir);
	});

	expect(shouldBeError(() => {
		server.addVirtualDir("/static-file/*", streamDir);
	})).toBeInstanceOf(Error);
	expect(shouldBeError(() => {
		server.addVirtualDir("/:static-file", streamDir);
	})).toBeInstanceOf(Error);
});

registerView(async (app: IApplication, controller: IController, server: ICwServer) => {
	const downloadDir = server.mapPath("/upload/data/");
	if (!fs.existsSync(downloadDir)) {
		fsw.mkdirSync(server.mapPath("/"), "/upload/data/");
	}
	const tempDir: string = server.mapPath("/upload/temp/");
	fsw.mkdirSync(tempDir);
	controller.post('/post-test-data', async (ctx: IContext) => {
		console.log(`IsLocal=>${ctx.req.isLocal}`);
		console.log(`IsLocal=>${ctx.req.ip}`);
		expect(ctx.req.isLocal).toBeTruthy();
		expect(ctx.req.isLocal).toBeTruthy();
		const parser: IBodyParser = getBodyParser(ctx.req, tempDir);
		try {
			parser.parse((err) => {
				ctx.res.json(parser.getJson());
				parser.dispose();
			});
		} catch (e) {
			console.log(e);
			ctx.res.json({});
		}
	}).post('/post-text-data', async (ctx: IContext) => {
		const parser: IBodyParser = getBodyParser(ctx.req, tempDir);

		try {
			ctx.server.createBundle("");
		} catch (e) {
			expect(e).toBeInstanceOf(Error);
		}

		try {
			if (!parser.isRawData()) {
				throw new Error("Invalid conent type found");
			}
			parser.parse((err) => {
				try {
					parser.getJson();
				} catch (pe) {
					// console.log(pe);
				}
				const text = parser.getData();
				parser.dispose();
				ctx.res.json({
					length: text.length
				});
			});
		} catch (e) {
			console.log(e);
			ctx.res.json({});
		}
	}).post('/post', async (ctx: IContext, requestParam?: IRequestParam) => {
		const task: string | void = typeof (ctx.req.query.task) === "string" ? ctx.req.query.task.toString() : void 0;
		const parser: IBodyParser = getBodyParser(ctx.req, tempDir);
		if (parser.isMultipart()) {
			return ctx.next(404);
		}
		expect(ctx.req.isMobile).toBeTruthy();
		expect(ctx.req.isMobile).toBeTruthy();
		if (task && task === "ERROR") {
			try {
				await parser.parseAsync();
			} catch (e) {
				expect(e).toBeInstanceOf(Error);
			}
		}
		parser.parse((err) => {
			const result: { [key: string]: any; } = {};
			if (parser.isAppJson()) {
				result.isJson = true;
			}
			expect(shouldBeError(() => {
				parser.saveAsSync(downloadDir);
			})).toBeInstanceOf(Error);
			expect(shouldBeError(() => {
				parser.getFiles((pf) => { return; });
			})).toBeInstanceOf(Error);
			expect(shouldBeError(() => {
				parser.getUploadFileInfo();
			})).toBeInstanceOf(Error);
			if (err && err instanceof Error) {
				ctx.res.json(Util.extend(result, { error: true, msg: err.message }));
			} else {
				ctx.res.json(Util.extend(result, parser.getJson()));
			}
			return ctx.next(200);
		});
	}).post('/post-async/:id', async (ctx: IContext, requestParam?: IRequestParam) => {
		const parser: IBodyParser = getBodyParser(ctx.req, tempDir);

		if (parser.isUrlEncoded() || parser.isAppJson()) {
			await parser.parseAsync();
			ctx.res.asHTML(200).end(JSON.stringify(parser.getJson()));
		} else {
			parser.saveAsSync(downloadDir);
			parser.dispose();
			ctx.res.asHTML(200).end("<h1>success</h1>");
		}

	}).post('/post-data', async (ctx: IContext, requestParam?: IRequestParam) => {
		const parser: IBodyParser = getBodyParser(ctx.req);
		expect(shouldBeError(() => {
			parser.setMaxBuffLength(0);
		})).toBeInstanceOf(Error);
		expect(shouldBeError(() => {
			parser.setMaxBuffLength(-1);
		})).toBeInstanceOf(Error);
		parser.setMaxBuffLength(1024 * 1);// 1kb
		parser.parse((err?: Error): void => {
			expect(err).toBeInstanceOf(Error);
			if (err)
				return ctx.transferError(err);
			return ctx.res.status(200).json(parser.getUploadFileInfo());
		});
	}).post('/upload-invalid-file', async (ctx: IContext, requestParam?: IRequestParam): Promise<void> => {
		const parser: IBodyParser = getBodyParser(ctx.req);
		try {
			await parser.parseAsync();
			ctx.res.status(200).json(parser.getUploadFileInfo());
		} catch (e: any) {
			parser.dispose();
			ctx.transferError(e);
		}
	}).post('/abort-error', async (ctx: IContext, requestParam?: IRequestParam): Promise<void> => {
		const parser: IBodyParser = getBodyParser(ctx.req, tempDir);
		let err: Error | undefined;
		try {
			parser.setMaxBuffLength(1024 * 1024 * 20);
			await parser.parseAsync();
		} catch (e: any) {
			err = e;
		}
		parser.dispose();
		if (err) {
			if (err.message.indexOf("CLIENET_DISCONNECTED") > -1) return ctx.next(-500);
			console.log(err);
			ctx.transferError(err);
			return;
		}
		throw new Error("Should not here...");
	}).post('/upload-malformed-data', async (ctx: IContext, requestParam?: IRequestParam): Promise<void> => {
		ctx.req.push("This is normal line\n".repeat(5));
		const parser: IBodyParser = getBodyParser(ctx.req, tempDir);
		let err: Error | undefined;
		try {
			await parser.parseAsync();
		} catch (e: any) {
			err = e;
		} finally {
			parser.dispose();
		}

		if (err) {
			server.addError(ctx, err);
			return server.transferRequest(ctx, 500);
		}
		// throw new Error( "Should not here..." );
	}).post('/form-data', async _ctx => {
		const parser: IBodyParser = getBodyParser(_ctx.req);
		try {
			console.log(_ctx.req.get("content-type"));
			await parser.parseAsync();
			_ctx.res.status(200).json(parser.getJson());
		} catch (ex) {
			_ctx.transferError(ex as any);
		}
	}).post('/upload-skip', async (ctx: IContext, requestParam?: IRequestParam): Promise<void> => {
		const parser: IBodyParser = getBodyParser(ctx.req, tempDir);
		parser.skipFile = (fileInfo) => {
			const skip = fileInfo.getFileName().indexOf("index.ts") > -1;
			if (!skip) {
				fileInfo.changePath(path.resolve(`${tempDir}/${fileInfo.getFileName()}`));
			}
			return skip;
		}

		try {
			await parser.parseAsync();
			const data: UploadFileInfo[] = parser.getUploadFileInfo();
			ctx.json(data);
			ctx.next(200);
		} finally {
			parser.dispose();
		}

	}).post('/upload-test', async (ctx: IContext, requestParam?: IRequestParam): Promise<void> => {
		try {
			const parser: IBodyParser = getBodyParser(ctx.req, tempDir);
			expect(shouldBeError(() => {
				parser.getFiles((pf) => {
					console.log(pf);
				});
			})).toBeInstanceOf(Error);
			expect(shouldBeError(() => {
				parser.getUploadFileInfo();
			})).toBeInstanceOf(Error);
			expect(shouldBeError(() => {
				parser.getData();
			})).toBeInstanceOf(Error);
			await parser.parseAsync();
			parser.getFiles((pf, fdone) => {
				console.log(pf?.getFileName());
				fdone?.();
			});
			const data: UploadFileInfo[] = parser.getUploadFileInfo();
			parser.saveAsSync(downloadDir);
			parser.dispose();
			ctx.res.status(200).json(data.shift() || {});
		} catch (e: any) {
			console.log("/upload-test error");
			console.log(e);
			ctx.transferError(e);
		}
	}).post('/upload-non-bolock', async (ctx: IContext, requestParam?: IRequestParam) => {
		if (ctx.res.isAlive) {
			expect(ctx.req.get("content-type")).toBeDefined();
			const parser: IBodyParser = getBodyParser(ctx.req, tempDir);
			return parser.parse((err) => {
				assert(err === undefined, "parser.parse");
				const data: UploadFileInfo[] = parser.getUploadFileInfo();
				return parser.getFiles((file?: IPostedFileInfo, done?: () => void): void => {
					if (!file || !done) return ctx.res.status(200).send(data.shift() || {});
					expect(parser.getData()).toBeDefined();
					return file.read((rerr: Error | NodeJS.ErrnoException | null, buff: Buffer): void => {
						assert(rerr === null, "file.read");
						expect(buff).toBeInstanceOf(Buffer);
						return parser.saveAs(downloadDir, (serr: Error | NodeJS.ErrnoException | null): void => {
							assert(serr === null, "file.saveAs");
							expect(shouldBeError(() => {
								ctx.res.status(0);
							})).toBeInstanceOf(Error);
							ctx.res.status(200).send(data.shift() || {});
							expect(shouldBeError(() => {
								ctx.res.send("Nothing....");
							})).toBeInstanceOf(Error);
						}, ctx.handleError.bind(ctx));
					});
				});
			});
		}
	}).post('/upload', async (ctx: IContext, requestParam?: IRequestParam): Promise<void> => {
		const saveTo = typeof (ctx.req.query.saveto) === "string" ? ctx.req.query.saveto.toString() : void 0;
		const parser: IBodyParser = getBodyParser(ctx.req, tempDir);
		expect(shouldBeError(() => {
			parser.saveAsSync(downloadDir);
		})).toBeInstanceOf(Error);
		parser.parse((err) => {
			assert(err === undefined, "parser.parse");
			if (!parser.isMultipart()) {
				ctx.next(404);
			} else {
				const data: UploadFileInfo[] = parser.getUploadFileInfo();
				parser.getFilesSync((file: IPostedFileInfo): void => {
					expect(file.readSync()).toBeInstanceOf(Buffer);
					if (saveTo) {
						if (saveTo === "C") {
							file.dispose();
						}
						return;
					}
					file.saveAsSync(`${downloadDir}/${Util.UUID()}_${file.getFileName()}`);
					expect(shouldBeError(() => {
						file.readSync();
					})).toBeInstanceOf(Error);
					expect(shouldBeError(() => {
						file.saveAsSync(`${downloadDir}/${Util.UUID()}_${file.getFileName()}`);
					})).toBeInstanceOf(Error);
				});

				if (saveTo && saveTo !== "C") {
					expect(shouldBeError(() => {
						parser.saveAsSync(server.mapPath("/upload/data/schema.json"));
					})).toBeInstanceOf(Error);
					parser.saveAsSync(downloadDir);
				}

				ctx.json(data.shift() || {});
				ctx.next(200);
			}
			parser.dispose();
			expect(parser.dispose()).not.toBeInstanceOf(Error);
		});
	});
});

registerView(async (app: IApplication, controller: IController, server: ICwServer) => {

	function _createContext(ctx: IContext) {

		const creq = Object.create(
			Object.getPrototypeOf(ctx.req),
			Object.getOwnPropertyDescriptors(ctx.req)
		) as IRequest;

		const cres = Object.create(
			Object.getPrototypeOf(ctx.res),
			Object.getOwnPropertyDescriptors(ctx.res)
		) as IResponse;

		// @ts-ignore
		creq._id = undefined;

		return server.createContext(creq, cres, (code) => {
			console.log("Dummy Context", creq.id, code);
			_ctxManager.removeContext(creq.id)
		});
	}

	controller
		.get("/test-context", async (ctx: IContext) => {
			ctx.req.cleanSocket = true;
			ctx.res.cleanSocket = true;

			const ctx1: IContext = _createContext(ctx);

			ctx.res.json({
				done: true
			});

			try {
				expect(escapePath()).toBeDefined();
				const mCtx: IContext = server.createContext(Object.create({
					id: "1010", dispose() {
						// Nothing to do
					},
					path: "/index.html"
				}), Object.create({
					headersSent: false,
					id: "1010", dispose() {
						// Nothing to do
					}
				}), () => {
					// Nothing to do
				});
				const _transferError = mCtx.transferError;
				mCtx.transferError = (err) => {
					console.log(`Handle error-> ${err.message}`);
					// nothing to do
				}
				mCtx.handleError(null, () => {
					throw new Error("test exception...");
				});
				mCtx.transferError = _transferError;
				_ctxManager.removeContext("10101");
				_ctxManager.getMyContext("10101");
				_ctxManager.removeContext("1010");
				mCtx.dispose();
				mCtx.transferError(new Error("Test"));
				mCtx.handleError(null, () => {
					// Nothing to do
				});
				mCtx.redirect("/test");
				mCtx.write("");
				mCtx.transferRequest(0);
				mCtx.signOut();
				mCtx.setSession("Test", "Test", {});

				ctx1.path = "/not-found/404/";
				ctx1.req.path = "/not-found/404/";
				ctx1.next = (code, transfer) => {
					// Nothing to do....!
					expect(code).toEqual(404);
				}

				const oldDoc: string[] = server.config.defaultDoc;
				server.config.defaultDoc = [];

				const ctx2: IContext = _createContext(ctx1);

				await controller.processAny(ctx1);

				server.config.defaultDoc = oldDoc;
				ctx2.path = "";
				ctx2.req.path = "";

				const ctx3: IContext = _createContext(ctx2);
				await controller.processAny(ctx2);

				const oldext: string = server.config.defaultExt;
				server.config.defaultExt = "";
				server.config.defaultDoc = [];

				const ctx4: IContext = _createContext(ctx3);
				await controller.processAny(ctx3);

				ctx4.path = "/not-found/";
				ctx4.req.path = "/not-found/";

				const ctx5: IContext = _createContext(ctx4);
				await controller.processAny(ctx4);

				server.config.defaultExt = oldext;
				server.config.defaultDoc = oldDoc;
				ctx5.path = "/not-found/index";
				ctx5.req.path = "/not-found/index";

				const ctx6: IContext = _createContext(ctx5);
				await controller.processAny(ctx5);

				const oldEncoding = ctx6.req.headers['accept-encoding'];
				ctx6.req.headers['accept-encoding'] = void 0;
				expect(HttpCache.isAcceptedEncoding(ctx6.req.headers, "NOTHING")).toBeFalsy();
				expect(_HttpCache.isAcceptedEncoding(ctx6.req.headers, "NOTHING")).toBeFalsy();
				ctx6.req.headers['accept-encoding'] = oldEncoding;
				const treq = ctx6.transferRequest;
				ctx6.transferRequest = (toPath: string | number): void => {
					if (typeof (toPath) === "string")
						expect(toPath.indexOf("404")).toBeGreaterThan(-1);
					else
						expect(toPath).toEqual(404);
				}

				const ctx7: IContext = _createContext(ctx6);
				const ctx8: IContext = _createContext(ctx6);
				await mimeHandler.renderAsync(ctx6);

				expect(mimeHandler.isValidExtension(ctx7.extension)).toBeFalsy();
				ctx7.transferRequest = treq;
				(() => {
					const oldEnd = ctx7.res.end;
					ctx7.res.end = function (...arg: any[]): IResponse {
						expect(arg.length).toBeGreaterThanOrEqual(0);
						return this;
					}

					expect(shouldNotError(() => {
						ctx7.res.status(200).send("Nothing to do...");
						ctx7.res.setHeader('Content-Type', "");
						ctx7.res.send(true);
						ctx7.res.setHeader('Content-Type', "");
						ctx7.res.send(1000);
						ctx7.res.setHeader('Content-Type', "");
						ctx7.res.send(Buffer.from("Nothing to do...."));
					})).not.toBeInstanceOf(Error);

					ctx7.res.status(204).send();

					expect(shouldBeError(() => {
						ctx7.res.status(200).send();
					})).toBeInstanceOf(Error);

					ctx7.res.end = oldEnd;
				})();

				(() => {
					const parser: IBodyParser = getBodyParser(ctx8.req, server.mapPath("/upload/temp/"));
					expect(shouldBeError(() => {
						parser.getData();
					})).toBeInstanceOf(Error);
					parser.dispose();
				})();

				expect(decodeBodyBuffer(Buffer.from("data==10&p=10&a"))).toBeInstanceOf(Object);

				process.env.TASK_TYPE = 'TESTX';

				ctx8.res.asJSON(200, 1);
				ctx8.res.compress("Test Compress", "text");

				expect(shouldBeError(() => {
					ctx8.res.compress(Buffer.from("Test Compress"), "bin");
				})).toBeInstanceOf(Error);

			} catch (e) {
				console.log(e);
			}
		}).get('/test-response-error', async (ctx: IContext, requestParam?: IRequestParam) => {
			expect(ctx.res.sendIfError("NOT-ERROR")).toBeFalsy();
			expect(ctx.res.sendIfError(new Error("test-response-error"))).toBeTruthy();
			const res: IResponse = ctx.res;
			setImmediate(() => {
				expect(res.sendIfError(new Error("test-response-error"))).toBeTruthy();
			});
		})
		.get('/controller-error', async (ctx: IContext, requestParam?: IRequestParam) => {
			throw new Error("runtime-error");
		})
		.get('/ctx-handle-error', async (ctx: IContext) => {
			ctx.handleError(new Error("ctx-handle-error"), () => {
				ctx.res.status(200).end("Must be not here");
			});
		})
		.any('/test-any/*', async (ctx: IContext, requestParam?: IRequestParam) => {
			ctx.res.setHeader('cache-control', 'no-store, no-cache, must-revalidate, immutable');
			ctx.res.noCache();
			ctx.res.setHeader('cache-control', 'max-age=300');
			ctx.res.noCache();
			expect(server.passError(ctx)).toBeFalsy();
			ctx.res.status(200, { 'cache-control': void 0 });
			ctx.res.status(200).json({ reqPath: ctx.path, servedFrom: "/test-any/*", q: requestParam });
			ctx.req.setSocketNoDelay(true);
			ctx.res.send = () => {
				return void 0;
			}
			ctx.addError(new Error("Error Test"));
			expect(server.passError(ctx)).toBeTruthy();
			server.config.isDebug = false;
			server.addError(ctx, new Error("__INVALID___"));
			// @ts-ignore
			ctx.next(undefined, "NOP");
			ctx.next(undefined, true);
			server.config.isDebug = true;
			// expect(server.passError(ctx)).toBeTruthy();
			_ctxManager.disposeContext(ctx);
			ctx.addError(new Error("Error Test"));
			_ctxManager.disposeContext(ctx);
			_ctxManager.removeContext("12");
			_ctxManager.getMyContext("12");
		})
		.get('/task/:id/*', async (ctx: IContext, requestParam?: IRequestParam) => {
			return ctx.res.json({ reqPath: ctx.path, servedFrom: "/task/:id/*", q: requestParam });
		})
		.get('/test-c/:id', async (ctx: IContext, requestParam?: IRequestParam) => {
			ctx.addError(new Error("Error Test"));
			return ctx.res.json({ reqPath: ctx.path, servedFrom: "/test-c/:id", q: requestParam });
		})
		.get('/dist/*', async (ctx: IContext, requestParam?: IRequestParam) => {
			return ctx.res.json({ reqPath: ctx.path, servedFrom: "/dist/*", q: requestParam });
		})
		.get('/user/:id/settings', async (ctx: IContext, requestParam?: IRequestParam) => {
			return ctx.res.json({ reqPath: ctx.path, servedFrom: "/user/:id/settings", q: requestParam });
		})
		.get('/ksdafsfasbd', async (ctx: IContext) => {
			await Util.sendResponseAsync(ctx, "/invalid/not-found/no.html");
		});

});

registerView(async (app: IApplication, controller: IController, server: ICwServer) => {

	{
		const enc = server.encryption.encrypt("Hello World..");
		expect(enc.length).toBeGreaterThan(0);
		const dec = server.encryption.decrypt(enc);
		expect(dec.length).toBeGreaterThan(0);
		expect(server.encryption.decrypt("Hello World..").length).toEqual(0);
	}
	function _parseUserData(session: Session) {
		session.parseUserData((d) => d);
		session.parseUserData((d) => d, 'userData');
	}
	controller
		.get('/get-file', async (ctx: IContext) => {
			await Util.sendResponseAsync(
				ctx, server.mapPath("index.html"), "text/plain"
			);
		})
		.any('/cookie', async (ctx: IContext, requestParam?: IRequestParam) => {
			ctx.res.cookie("test-1", "test", {
				domain: "localhost", path: "/",
				expires: new Date(), secure: true,
				sameSite: true
			});
			ctx.res.cookie("test-2", "test", {
				domain: "localhost", path: "/",
				expires: new Date(), secure: true,
				sameSite: 'lax'
			});
			ctx.res.cookie("test-3", "test", {
				domain: "localhost", path: "/",
				expires: new Date(), secure: true,
				sameSite: 'none'
			});
			ctx.res.cookie("test-4", "test", {
				domain: "localhost", path: "/",
				expires: new Date(), secure: true,
				sameSite: 'strict'
			});
			expect(ctx.req.cookies).toBeInstanceOf(Object);
			expect(ctx.req.ip).toBeDefined();
			expect(ctx.req.ip).toBeDefined();
			expect(ctx.res.get('Set-Cookie')).toBeDefined();
			expect(ctx.req.get('cookie')).toBeDefined();
			expect(ctx.res.get('server')).toEqual("FSys Frontend");
			expect(ctx.res.isAlive).toBeTruthy();
			server.config.session.isSecure = true;
			server.setDefaultProtectionHeader(ctx.res);
			server.config.session.isSecure = false;
			expect(shouldBeError(() => {
				server.transferRequest(ctx, 200);
			})).toBeInstanceOf(Error);
			ctx.res.json({ task: "done" });
			return void 0;
		})
		.any('/echo', async (ctx: IContext, requestParam?: IRequestParam) => {
			ctx.res.writeHead(200, {
				"Content-Type": ctx.req.headers["content-type"] || "text/plain"
			});
			ctx.req.pipe(ctx.res);
			return void 0;
		})
		.any('/response', async (ctx: IContext, requestParam?: IRequestParam) => {
			if (ctx.req.method === "GET") {
				if (ctx.req.query.task === "gzip") {
					const data = ctx.req.query.data;

					expect(shouldBeError(() => {
						const stringBigInt = BigInt("123456789012345678901234567890");
						ctx.res.send(stringBigInt as any);
					})).toBeInstanceOf(Error);

					expect(ctx.req.acceptEncoding()).toEqual("gzip");

					return ctx.res.json(typeof (data) === "string" ? JSON.parse(data) : data, 'gzip', (err) => {

						if (err) {
							ctx.server.addError(ctx, err || "");
							ctx.next(500);
						}

					}), void 0;
				}

				return ctx.next(404);
			}

			const parser = getBodyParser(ctx.req);

			try {

				await parser.parseAsync();

				const data = parser.getJson();

				if (ctx.req.query.task === "gzip" || ctx.req.query.task === 'gzip-stream') {

					ctx.res.json(
						data, "gzip"
					);

					if (ctx.req.query.task === 'gzip') {
						// Connection Disconnected
						ctx.res.json(
							data, "gzip"
						);
					}

					setTimeout(() => {
						expect(ctx.sendBadRequest(data)).toBeUndefined();
					}, 100);

					return;
				}

				ctx.res.json(
					data, 'br'
				);


				if (ctx.req.query.task === 'brotli') {
					expect(shouldBeError(() => {
						ctx.res.json(
							data, 'zstd'
						);
					})).toBeInstanceOf(Error);
				}

			} catch (ex) {
				ctx.transferError(ex as any);
			} finally {
				parser.dispose();
			}

		}).get('/is-authenticate', async (ctx: IContext, requestParam?: IRequestParam) => {
			if (!ctx.req.query.loginId)
				return ctx.next(401);

			SessionSecurity.isValidSession(ctx.req);
			const olPart = ctx.req.session.ipPart;
			// @ts-ignore
			ctx.req.session._obj.ipPart = undefined;
			SessionSecurity.isValidSession(ctx.req);
			// @ts-ignore
			ctx.req.session._obj.ipPart = olPart;
			// @ts-ignore
			_parseUserData(ctx.req.session);
			if (ctx.session.loginId !== ctx.req.query.loginId)
				return ctx.next(401);

			ctx.jsonIfDebug(ctx.session.data, {});
			return ctx.next(200);
		})
		.get('/signout', async (ctx: IContext, requestParam?: IRequestParam) => {
			if (!ctx.session.isAuthenticated) {
				console.log(ctx.session);
				return ctx.next(401, true);
			}

			ctx.signOut().redirect("/", true);
			ctx.next(302, true);
		})
		.any('/redirect', async (ctx: IContext, requestParam?: IRequestParam) => {
			return ctx.redirect("/", true), ctx.next(302, false);
		})
		.any('/pass-error', async (ctx: IContext, requestParam?: IRequestParam) => {
			server.addError(ctx, new Error('test pass-error'));
			server.addError(ctx, 'test pass-error');
			return server.passError(ctx), void 0;
		})
		.get('/authenticate', async (ctx: IContext, requestParam?: IRequestParam) => {
			if (!ctx.req.query.loginId) {
				if (!ctx.req.session.isAuthenticated) return ctx.next(401);
				return ctx.res.status(302).redirect("/"), ctx.next(302, false);
			}
			const loginID = ctx.req.query.loginId.toString();
			const result = {
				code: 200,
				data: {
					token: "",
					hash: "",
					userInfo: {
						loginId: ""
					},
					error: false
				}
			};
			if (ctx.req.session.isAuthenticated) {
				result.data.hash = Encryption.toMd5(ctx.req.session.loginId);
				result.data.userInfo.loginId = ctx.req.session.loginId;
			} else {
				// server.db.query()
				// perform pgsql here with this incomming token
				result.data.token = Util.guid();
				result.data.hash = Encryption.toMd5(loginID);
				result.data.userInfo.loginId = loginID;
				result.data.error = false;
				// res, loginId, roleId, userData
				ctx.setSession( /*loginId*/loginID,/*roleId*/"Admin", /*userData*/{ token: result.data.token });
			}
			ctx.res.writeHead(result.code, { 'Content-Type': 'application/json' });
			ctx.write(JSON.stringify(result.data));
			ctx.res.end();
			ctx.next(200);
		});
});
// Routes added for the 2026-12 test rewrite: they reach branches of the body parser, context,
// request and response that the original routes above do not.
registerView(async (app: IApplication, controller: IController, server: ICwServer) => {
	const tempDir: string = server.mapPath("/upload/temp/");
	const outDir: string = server.mapPath("/upload/async/");

	controller.post('/body-normalize', async (ctx: IContext) => {
		const parser: IBodyParser = getBodyParser(ctx.req, tempDir);
		try {
			await parser.parseAsync();
			// saveAs() on a non-multipart body reports through the error handler
			await new Promise<void>((resolve) => {
				parser.saveAs(outDir, () => resolve(), (err, next) => {
					expect(err).toBeInstanceOf(Error);
					next();
				});
			});
			ctx.res.json(parser.getJson(true));
		} catch (e: any) {
			ctx.transferError(e);
		} finally {
			parser.dispose();
		}
	}).post('/upload-async', async (ctx: IContext) => {
		const parser: IBodyParser = getBodyParser(ctx.req, tempDir);
		try {
			await parser.parseAsync();
			const sizes: number[] = [];
			await parser.getFilesAsync(async (file: IPostedFileInfo) => {
				sizes.push((await file.readAsync()).length);
			});

			await parser.saveAsAsync(outDir);
			ctx.res.json({ count: sizes.length, sizes });
		} catch (e: any) {
			ctx.transferError(e);
		} finally {
			parser.dispose();
		}
	});

	controller.get('/ctx-api', async (ctx: IContext) => {
		const task = String(ctx.req.query.task || "");
		switch (task) {
			case "bad-request-empty": return ctx.sendBadRequest();
			case "bad-request-text": return ctx.sendBadRequest("bad text");
			case "bad-request-json": return ctx.sendBadRequest({ bad: true });
			case "json-if-debug": return ctx.jsonIfDebug({ debug: true }, { debug: false });
			case "accept-encoding": return ctx.res.json({ encoding: ctx.req.acceptEncoding() });
			case "mode":
				return ctx.res.json({ isDebug: server.isDebug, isAPIMode: server.isAPIMode });
			case "send-undefined":
				expect(shouldBeError(() => ctx.res.status(200).send(undefined as any))).toBeInstanceOf(Error);
				return ctx.res.send("<b>html by default</b>");
			case "compress-error": {
				const res: any = ctx.res;
				let reported: Error | undefined;
				// no error: nothing happens
				res._onCompressionError(null);
				// an aborted client is not reported
				res._onCompressionError(Object.assign(new Error("closed"), { code: "ERR_STREAM_PREMATURE_CLOSE" }));
				// a real pipeline error is sent to the client and the callback
				res._onCompressionError(new Error("pipeline failed"), (err: Error) => { reported = err; });
				expect(reported).toBeInstanceOf(Error);
				return;
			}
			case "compress-callback-error": {
				const res: any = ctx.res;
				let reported: Error | undefined;
				res._onCompress("json", undefined, "gzip", 200, (err: Error) => { reported = err; }, new Error("compress failed"));
				expect(reported).toBeInstanceOf(Error);
				return;
			}
			case "redirect-transfer":
				return ctx.transferRequest(server.mapPath("/index.html"));
			case "number-path":
				expect(shouldBeError(() => server.transferRequest(ctx, { isErrorCode: false } as any))).toBeInstanceOf(Error);
				return ctx.res.json({ ok: true });
			case "dispose": {
				ctx.res.json({ disposed: true });
				ctx.dispose();
				// every helper is a no-op once the context is disposed
				ctx.json({});
				ctx.jsonIfDebug({}, {});
				ctx.sendBadRequest();
				return;
			}
		}
		return ctx.next(404);
	}).get('/ctx-error', async (ctx: IContext) => {
		// production / API mode error rendering is driven from the spec
		const code = Number(ctx.req.query.code || 500);
		if (ctx.req.query.add === "1") server.addError(ctx, new Error("added in production"));
		if (ctx.req.query.pass === "1") return void server.passError(ctx);
		return ctx.next(code);
	});
});
