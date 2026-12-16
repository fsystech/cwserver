# cwserver

**A complete, dependency-light web server framework for Node.js — written in TypeScript.**

[![npm version](https://img.shields.io/npm/v/cwserver.svg)](https://www.npmjs.com/package/cwserver)
[![npm downloads](https://img.shields.io/npm/dt/cwserver.svg)](https://www.npmjs.com/package/cwserver)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Types](https://img.shields.io/badge/types-TypeScript-3178c6.svg)](#typescript)

`cwserver` is built on top of Node's native `http` module and gives you, out of the box:
a flexible router, secure sessions, a body/multipart parser, a server-side template engine,
a static-file/MIME handler with HTTP caching, gzip/brotli responses, a resource bundler,
Socket.IO integration, and a project scaffolder — with only two runtime dependencies
(`destroy` and `streamsearch`).

---

## Table of contents

- [Features](#features)
- [Installation](#installation)
- [Quick start](#quick-start)
- [How it fits together](#how-it-fits-together)
- [Routing and controllers](#routing-and-controllers)
- [Context, request and response](#context-request-and-response)
- [Body parsing and file uploads](#body-parsing-and-file-uploads)
- [Sessions](#sessions)
- [Template engine](#template-engine)
- [Bundler](#bundler)
- [Static files, virtual directories and streaming](#static-files-virtual-directories-and-streaming)
- [WebSocket (Socket.IO)](#websocket-socketio)
- [Low-level `App()`](#low-level-app)
- [Configuration (`app.config.json`)](#configuration-appconfigjson)
- [Security](#security)
- [Async API and deprecated callbacks](#async-api-and-deprecated-callbacks)
- [Performance notes](#performance-notes)
- [Public API](#public-api)
- [TypeScript](#typescript)
- [Repository layout](#repository-layout)
- [Development](#development)
- [Test suite](#test-suite)
- [Contributing](#contributing)
- [License](#license)

---

## Features

| Area | What you get |
| --- | --- |
| **Routing** | `get` / `post` / `any` controllers, named params (`/user/:id`), trailing wildcards (`/assets/*`), duplicate-route detection |
| **Views** | Modular route registration with `registerView()` — split your app into as many view modules as you like |
| **Sessions** | Authenticated (AES-256-GCM) cookie sessions, role checks, and IP-part binding to help prevent session hijacking |
| **Body parser** | `application/json`, `x-www-form-urlencoded`, `text/plain` and `multipart/form-data` (streaming, with file save/skip/read helpers and a max-buffer limit) |
| **Template engine** | `{% … %}` script blocks, `{= expr =}` output, `#extends` / `#attach` layouts, placeholders, optional in-memory or file caching |
| **Static files** | MIME table, `ETag` / `If-None-Match` / `If-Modified-Since` (304), `Range` streaming, per-extension no-cache list |
| **Compression** | `gzip` and brotli (`br`) for JSON, templates, static files and bundles |
| **Bundler** | Combine many JS/CSS files into one cached response with an encrypted, tamper-proof file list in the URL |
| **Virtual directories** | Mount any folder on disk under a URL prefix |
| **Hidden directories** | Block `/lib/`, `/config/`, … from being served (case-insensitive) |
| **Socket.IO** | Session-aware socket server with owners, groups and lookup by login, hash, role or token |
| **Security helpers** | Authenticated AES-256-GCM encryption, MD5, URI-safe encryption, default protection headers, HTML escaping, proxy-aware client IP — see [Security](#security) |
| **Logging** | Buffered file logger with colored console output |
| **Config validation** | `app.config.json` is validated against the bundled [`schema.json`](schema.json) |
| **Scaffolding** | `createProjectTemplate()` generates a ready-to-run project |

---

## Installation

```bash
npm install cwserver
```

`cwserver` ships its own TypeScript declarations (`dist/index.d.ts`) and a project template
(`dist/project_template`). Socket.IO is **optional** — install `socket.io` yourself only if you
want WebSocket support.

> **Node.js:** the code uses `node:`-prefixed imports, so use a Node.js release that supports
> them (the current LTS is recommended).

---

## Quick start

### 1. Scaffold a project

Create `create-project.js`:

```js
const { createProjectTemplate } = require('cwserver');

createProjectTemplate({
    appRoot: __dirname,       // directory that will contain your site folder
    projectRoot: 'www',       // name of the site folder to create
    // allExample: true,      // also copy the /example and /lib (pgsql, mysql) samples
    // force: true            // delete projectRoot first if it already exists
});
```

```bash
node create-project.js
```

This creates:

```
.
├── server.js            # entry point
├── web.config           # IIS / iisnode configuration
└── www/                 # your site (projectRoot)
    ├── config/app.config.json
    ├── lib/view/main.js # sample view (routes live here)
    ├── template/        # master / header / footer templates
    ├── static/          # css, script
    ├── index.html
    └── web/temp/cache/  # runtime cache (created on first run)
```

### 2. Write the server entry

```js
// server.js
const { initilizeServer, ConsoleColor } = require('cwserver');

// optional: node server www
const wwwName = process.argv[2] || 'www';

const server = initilizeServer(__dirname, wwwName);

server.initAsync().then((app) => {
    process.on('SIGINT', async () => {
        await app.shutdownAsync();
        server.log.dispose();
        process.exit(0);
    });

    app.listen(server.port, () => {
        server.log.write(`
    [+] Server  : http://localhost:${server.port}
    [~] Running...
`, ConsoleColor.FgMagenta);
    });
});
```

> `initilizeServer()` (sic — spelled this way in the API) can be called **once per process**.
> `initAsync()` can also be called only once and resolves with the running `IApplication`.

### 3. Add a view

Views are listed in `config/app.config.json` (`"views": ["$root/$public/lib/view/main.js"]`).
`$root` is your `appRoot`, `$public` is your site folder.

```js
// www/lib/view/main.js
const { registerView } = require('cwserver');

registerView(async (app, controller, server) => {

    // attach the session to every request (needed for ctx.session / ctx.setSession)
    app.prerequisites((req, res, next) => {
        req.session = server.parseSession(req.headers, req.cookies);
        next();
    });

    controller
        .get('/', async (ctx) => {
            ctx.res.render(ctx, server.mapPath('/index.html'));
        })
        .get('/hello/:name', async (ctx, requestParam) => {
            ctx.res.json({ hello: requestParam.query.name });
            ctx.next(200);
        })
        .post('/echo', async (ctx) => {
            const parser = require('cwserver').getBodyParser(ctx.req);
            await parser.parseAsync();
            ctx.res.json(parser.getJson());
            parser.dispose();
        });
});
```

### 4. Run

```bash
node server www
```

---

## How it fits together

![CWSERVER Request Routing Pipeline](https://raw.githubusercontent.com/fsystech/cwserver/master/CWSERVER%20Request%20Routing%20Pipeline.png)

- **`App()`** (`lib/server-core.ts`) is the low-level HTTP application: prerequisites → routes → middlewares, plus the `request-begain`, `response-end`, `error` and `shutdown` events.
- **`CwServer`** (`lib/server.ts`) loads and validates the config, creates the logger, encryption, sessions and per-request `IContext`.
- **`Controller`** (`lib/app-controller.ts`) is the router you use inside views.
- **`registerView()`** (`lib/app-view.ts`) collects view modules; they run once, in `initAsync()`. Registering a view after initialisation throws.

---

## Routing and controllers

Inside a view you receive `(app, controller, server)`.

```js
controller
    .get('/', handler)                  // GET only
    .post('/submit', handler)           // POST only
    .any('/ping', handler)              // any method
    .get('/user/:id/settings', handler) // named parameter
    .get('/files/*', handler);          // trailing wildcard (must be last segment)

// handler signature
async (ctx, requestParam) => { /* … */ }
```

`requestParam` is `{ query: { [param]: string }, match: string[] }`:

| Route | Request | `requestParam` |
| --- | --- | --- |
| `/task/:id/*` | `/task/1/a/b` | `query.id === "1"`, `match` contains `"a"` … |

Rules enforced by the router (and covered by tests):

- Registering the same route twice (even across `get` / `post` / `any`) throws.
- `/*` may only appear at the end of a route; `:param` segments and wildcards can be combined as `/task/:id/*`.
- Exact routes are looked up in a map; param/wildcard routes are matched in order of route length.
- `controller.remove(route)`, `controller.delete(...keep)` and `controller.reset()` manage the route table at runtime.

---

## Context, request and response

Every handler receives an `IContext` — one instance per request.

### `ctx`

| Member | Description |
| --- | --- |
| `ctx.req` / `ctx.res` | Request / response (see below) |
| `ctx.path`, `ctx.extension` | Normalized path and file extension |
| `ctx.session` | The request's `ISession` |
| `ctx.server` | The `ICwServer` instance |
| `ctx.next(code?, transfer?)` | Finish/continue; an error status (e.g. `404`) renders the configured error page |
| `ctx.json(body)` | Send JSON (auto-compressed to the client's best encoding) |
| `ctx.redirect(url, force?)` | `302` redirect (`force` adds no-cache headers) |
| `ctx.transferRequest(path \| code)` | Server-side transfer to another path or error page |
| `ctx.write(chunk)` | Write without ending |
| `ctx.setSession(loginId, roleId, userData)` / `ctx.signOut()` | Create / clear the session (chainable) |
| `ctx.addError(err)` / `ctx.transferError(err)` / `ctx.handleError(err, next)` | Error plumbing |
| `ctx.isDisposed`, `ctx.dispose()` | Lifecycle |

### `ctx.req` (`IRequest extends IncomingMessage`)

`path`, `query`, `cookies`, `ip`, `id`, `session`, `isMobile`, `isLocal`, `get(header)`,
`acceptEncoding()`, `setSocketNoDelay()`.

- `req.ip` — the client address. `X-Real-IP` / `X-Forwarded-For` are used **only** when the
  connection comes from a trusted proxy (see [Client IP and reverse proxies](#client-ip-and-reverse-proxies)).
- `req.isLocal` — `true` only when both the socket peer and `req.ip` are loopback addresses, so it
  cannot be faked with headers and is not `true` for visitors forwarded by a proxy on the same host.

### `ctx.res` (`IResponse extends ServerResponse`)

| Method | Purpose |
| --- | --- |
| `status(code, headers?)` | Set status; chainable |
| `json(body, compress?, next?)` | JSON response, optional `'gzip'` / `'br'` |
| `send(chunk?)` | Send string / Buffer / number / boolean / object |
| `asHTML(code)` / `asJSON(code)` | Set status + content type, then `.end(…)` yourself |
| `type(ext)` | Set content type from an extension |
| `render(ctx, absPath, status?)` | Render a template / static file. Returns a `Promise<void>` you can `await` |
| `cookie(name, value, options)` | `Set-Cookie` with `sameSite`, `httpOnly`, `secure`, `maxAge`… |
| `redirect(url, force?)`, `noCache()`, `get()`, `set()` | Convenience |
| `compress(data, contentType, 'gzip' \| 'br')` | Explicit compression |
| `sendIfError(err)` | Send a 500 if `err` is an error and return `true` |
| `isAlive` | `false` once the client connection is gone |

---

## Body parsing and file uploads

```js
const { getBodyParser } = require('cwserver');

controller.post('/upload', async (ctx) => {
    const tempDir = server.mapPath('/upload/temp/');
    const saveDir = server.mapPath('/upload/data/');

    const parser = getBodyParser(ctx.req, tempDir);   // tempDir is used for multipart files
    parser.setMaxBuffLength(1024 * 1024 * 20);        // json / urlencoded / text, and each multipart text field (default 20 MB)
    parser.setMaxUploadSize(1024 * 1024 * 50);        // whole multipart request (default 100 MB)
    parser.setMaxFileSize(1024 * 1024 * 10);          // each uploaded file (default: only the upload limit)

    try {
        await parser.parseAsync();

        if (parser.isMultipart()) {
            const info = parser.getUploadFileInfo(); // metadata of every posted file
            parser.saveAsSync(saveDir);              // or per file: file.saveAsSync(path)
            ctx.json(info.shift() || {});
        } else {
            ctx.json(parser.getJson());              // json / urlencoded / text
        }
        ctx.next(200);
    } catch (e) {
        ctx.transferError(e);
    } finally {
        parser.dispose();                            // always dispose
    }
});
```

`IBodyParser` highlights:

- Detection: `isAppJson()`, `isUrlEncoded()`, `isMultipart()`, `isRawData()`
- Parsing: `parse(cb)`, `parseAsync()`, `parseSync()` (promise)
- Results: `getJson()`, `getData()` (raw text), `getUploadFileInfo()`
- Files: `getFiles(cb)` (non-blocking), `getFilesSync(cb)`, `getFilesAsync(fn)`, `saveAs(dir, cb, onError)`, `saveAsSync(dir)`
- Control: `skipFile = (file) => boolean` to skip/redirect individual uploads, `setMaxBuffLength(n)`,
  `setMaxUploadSize(n)`, `setMaxFileSize(n)`. A request over a limit rejects `parseAsync()`; a file over its
  limit stops being written and the parts after it are skipped.

Posted files (`IPostedFileInfo`) expose `getFileName()`, `read()` / `readSync()`, `saveAsSync(path)`, `changePath(path)` and `dispose()`.

> **Security:** `parser.saveAs*(dir)` reduces the client-supplied file name to a single safe segment
> (no `../`, `\`, drive letters or control characters) and prefixes it with a UUID, so uploads always
> land inside `dir`. `file.getFileName()` returns the **raw** name sent by the client — never use it
> directly in a path; if you call `file.saveAsSync(path)` yourself, build `path` from your own name.

---

## Sessions

Sessions are encrypted cookies, sealed with authenticated AES-256-GCM: a client can neither read
nor modify them, and a tampered cookie is treated as "no session". Configure them under `"session"`
in the config (`cookie`, `key`, `maxAge`, `isSecure`).

The session is **not** attached to requests automatically — register one `prerequisites`
handler that parses the cookie (this is exactly what the test views do):

```js
registerView(async (app, controller, server) => {
    app.prerequisites((req, res, next) => {
        req.session = server.parseSession(req.headers, req.cookies);
        next();
    });
    // …routes below
});
```

```js
controller
    .get('/login', async (ctx) => {
        ctx.setSession('alice', 'Admin', { token: 'abc' });   // loginId, roleId, userData
        ctx.res.status(200).send('signed in');
    })
    .get('/me', async (ctx) => {
        if (!ctx.session.isAuthenticated) return ctx.next(401);
        ctx.res.json({ user: ctx.session.loginId, isAdmin: ctx.session.isInRole('Admin') });
    })
    .get('/logout', async (ctx) => {
        ctx.signOut().redirect('/', true);
        ctx.next(302, true);
    });
```

`SessionSecurity` records the first three octets of the client IP in the session and invalidates
the session if it changes (`SessionSecurity.isValidSession(req)`). Behind a reverse proxy, make sure
the proxy is trusted (see [Client IP and reverse proxies](#client-ip-and-reverse-proxies)) — otherwise
every session is bound to the proxy's address. You can plug in custom
persistence through `server.onClearSession(ctx)`.

---

## Template engine

Files whose extension is in `config.template.ext` (default: `html`, `jsx`) are processed as
templates. Output can be cached in memory or on disk (`template.cache`, `template.cacheType`),
and a changed template file is re-compiled on the next request.

```html
#extends /template/master.html

<impl-placeholder id="body">
    {% const items = ['a', 'b', 'c']; %}
    <ul>
    {% for (const item of items) { %}
        <li>{= item =}</li>
    {% } %}
    </ul>
    Hello, {= ctx.session.isAuthenticated ? ctx.session.loginId : 'guest' =}
</impl-placeholder>
```

| Syntax | Meaning |
| --- | --- |
| `{% … %}` | Run JavaScript |
| `{= expr =}` | Write the value of `expr` (same as `ctx.write(expr)`) |
| `#extends /path` | Use another template as the master; fill its `<placeholder id="…">` with `<impl-placeholder id="…">` |
| `#attach /path` | Inline another template |

Templates run in a sandboxed `vm` context with `ctx` available. A runtime error inside a template
is recorded and answered with `500`.

---

## Bundler

Combine many static files into a single request. Enable it with the `bundler` config block
(default route `/app/api/bundle/`). Build the URL from a template (or anywhere) with
`server.createBundle()`, which encrypts **and authenticates** the file list so clients cannot request
arbitrary files. As a second line of defense, every bundled file must also resolve inside the
application root (or the matching virtual directory); anything else is rejected:

```html
<script src="/app/api/bundle/?g={= ctx.server.createBundle(`
    $root/$public/static/script/test-1.js,
    $root/$public/static/script/test-2.js|__owner__
`) =}&ck=bundle_test&ct=text/javascript&rc=Y"></script>

<link rel="stylesheet" type="text/css" href="/app/api/bundle/?g={= ctx.server.createBundle(`
    $root/$public/static/css/test-1.css,
    $root/$public/static/css/test-2.css|__owner__
`) =}&ck=bundle_test&ct=text/css&rc=Y" />
```

| Query param | Meaning |
| --- | --- |
| `g` | Encrypted file list from `createBundle()` |
| `ck` | Cache key |
| `ct` | Content type (`text/javascript` or `text/css`) |
| `rc` | `Y` to revalidate on each request |

Bundles honour `If-None-Match` / `If-Modified-Since` (304), are gzip-compressed when accepted,
and can be cached on disk (`bundler.fileCache`, `bundler.tempPath`).

---

## Static files, virtual directories and streaming

- Files whose extension is listed in `config.mimeType` are served from your site folder with proper `Content-Type`, `ETag`, `Last-Modified` and compression (`staticFile.*`, `cacheHeader.*`, `noCache`).
- Add or override MIME types with `server.addMimeType('.ext', 'type/subtype')` or `setMimeType` / `getMimeType`.
- Mount extra folders with `server.addVirtualDir(route, absDir, handler?)`. The route cannot contain `:` or `*` and can be registered only once.

```js
registerView(async (app, controller, server) => {
    // serve files straight from disk
    server.addVirtualDir('/downloads', '/srv/files');

    // custom handler: stream media with HTTP Range support
    const { Streamer, HttpMimeHandler } = require('cwserver');
    const mime = new HttpMimeHandler();
    server.addVirtualDir('/media', '/srv/media', (ctx) => {
        const fs = require('fs');
        const file = `/srv/media/${ctx.path}`;
        fs.stat(file, (err, stat) => ctx.handleError(err, () =>
            Streamer.stream(ctx, file, mime.getMimeType(ctx.extension), stat)));
    });
});
```

- `hiddenDirectory` entries (e.g. `/lib/`, `/config/`) always return `404`, as does any request containing `$root` or `$public`.

---

## WebSocket (Socket.IO)

```js
const { registerView, socketInitilizer, wsClient } = require('cwserver');

const client = wsClient();

// events the browser may call; return `{ server: [...names], client: [...] }` when `me` is empty
client.on('getClient', (me, session, wsServer, server) => {
    const handlers = {
        'chat': (data) => {
            wsServer.getClientByExceptToken(me.token)
                    .forEach(c => c.sendMsg('on-chat', data));
        }
    };
    return !me ? { server: Object.keys(handlers), client: [] } : handlers;
});
client.on('connected',    (me, wsServer) => me.sendMsg('on-connected', { token: me.token }));
client.on('disConnected', (me, wsServer) => { /* cleanup */ });
// required: return true to accept a connection; false, nothing or a throw refuses it
// (the client gets a connect_error "Connection refused")
client.on('beforeInitiateConnection', (session, socket) => session.isAuthenticated);

registerView(async (app, controller, server) => {
    const ws = socketInitilizer(server, client);
    ws.create(require('socket.io'), app.httpServer);   // set "socketPath" in the config
});
```

`ICwSocketServer` offers `clients`, `isActiveSocket`, `exists`, `findByHash|Login|RoleId|Token`,
`getClientByExceptHash|Login|Token`, `getOwners(group?)`, `getSocket`, `removeSocket` and `sendMsg`.
See [`test/support/socket-client.ts`](test/support/socket-client.ts) for a complete example.

---

## Low-level `App()`

You can use the HTTP core on its own, without config files or controllers:

```js
const { App } = require('cwserver');

const app = App();

app
    .prerequisites((req, res, next) => {      // runs first, for every request
        console.log(req.method, req.path);
        next();
    })
    .use('/ping', (req, res, next) => {       // exact route (no ':' allowed here)
        res.status(200).type('text').send('pong');
    })
    .use('/static/*', handler, true)          // `true` = virtual (prefix) route
    .use((req, res, next) => next())          // final middleware
    .on('error', (req, res, err) => {
        if (res.isAlive) res.status(500).send(String(err));
    })
    .listen(3000, () => console.log('http://localhost:3000'));

// later
await app.shutdownAsync();                    // or app.shutdown(cb)
```

| Method / event | Description |
| --- | --- |
| `prerequisites(fn)` | Handlers executed before routing |
| `use(fn)` | Global (post-route) middleware |
| `use(route, fn, isVirtual?)` | Route handler; `*` wildcard allowed at the end |
| `on('request-begain' \| 'response-end' \| 'error' \| 'shutdown', fn)` | Lifecycle events |
| `listen(handle, cb?)` | Start (throws if already running) |
| `shutdown(cb)` / `shutdownAsync()` | Destroy open sockets and close |
| `clearHandler()` | Remove all handlers |
| `httpServer`, `isRunning`, `version` | Inspection |

Unmatched requests emit `error` with `"No route matched"`. Every response carries
`server: FSys Frontend` and `x-app-version` headers.

---

## Configuration (`app.config.json`)

Lives in `<site>/config/` and is validated against [`schema.json`](schema.json) — add
`"$schema": "../../node_modules/cwserver/schema.json"` for editor IntelliSense.
Use the `APP_CONFIG_NAME` environment variable to load a different file name.

```jsonc
{
  "$schema": "../../node_modules/cwserver/schema.json",
  "appName": "my-app",
  "version": "0.0.1",
  "isDebug": true,
  "encryptionKey": "change-me",         // required
  "socketPath": "",
  "template":   { "cache": true, "cacheType": "FILE", "ext": ["html", "jsx"] },
  "staticFile": { "fileCache": true, "compression": true, "minCompressionSize": 0, "tempPath": "/web/temp/cache/" },
  "cacheHeader":{ "maxAge": "7d", "serverRevalidate": true },
  "session":    { "cookie": "_session", "maxAge": "1d", "key": "change-me-too", "isSecure": false },
  "mimeType":   ["css", "js", "png", "gif", "ico", "map", "mp4", "pdf", "htm"],
  "defaultExt": ".html",
  "defaultDoc": ["index", "default"],
  "bundler":    { "enable": true, "fileCache": true, "route": "/app/api/bundle/", "compress": true, "tempPath": "/web/temp/", "reValidate": true },
  "views":      ["$root/$public/lib/view/main.js"],
  "hiddenDirectory": ["/lib/", "/config/", "/template/", "/web/"],
  "liveStream": [],
  "noCache":    [],
  "hostInfo":   { "origin": [], "root": "www", "hostName": "", "frameAncestors": "", "tls": false, "cert": {}, "port": 8080 },
  "database":   []
}
```

| Key | Description |
| --- | --- |
| `encryptionKey` | **Required.** Key for `server.encryption` and bundle URLs |
| `isDebug` | Request/response logging to the console |
| `views` | View modules to load. Supports `$root` (app root) and `$public` (site folder) |
| `mimeType` | Extensions served as static files |
| `defaultDoc` + `defaultExt` | Document served for directory requests (e.g. `/` → `index.html`); `defaultExt: ""` disables extension-less URLs |
| `template` | Template extensions and caching |
| `staticFile` | Compression, minimum size, server file cache and temp path |
| `cacheHeader.maxAge` | Browser cache lifetime, `<n>M` minutes, `H` hours, `D` days, `MM` months |
| `session` | Cookie name, key, lifetime, `Secure` flag |
| `bundler` | See [Bundler](#bundler) |
| `hiddenDirectory` | URL prefixes that always return `404` |
| `liveStream` | Extensions that your views stream themselves |
| `noCache` | Extensions served with no-cache headers |
| `hostInfo.port` | Listening port (`PORT` is used under iisnode) |
| `database` | Optional DB modules (`module`, `path`, `dbConn`) loaded into `server.db` — see `dist/project_template/lib/pgsql.js` / `mysql.js` |
| `errorPage` | Map of status code → custom error page |

Environment variables: `APP_CONFIG_NAME`, `IISNODE_VERSION` / `PORT`, `APP_POOL_ID`,
`DEFAULT_CONTENT_COMPRESSION` (`gzip` by default), `CW_TRUST_PROXY` (`auto` by default — see
[Client IP and reverse proxies](#client-ip-and-reverse-proxies)).

---

## Security

### What the framework does for you

| Protection | Details |
| --- | --- |
| **Authenticated encryption** | `Encryption.encrypt` / `server.encryption.*` use AES-256-GCM with a random IV per call and a key derived from your passphrase with scrypt. Ciphertexts start with `v2.`; any modification is detected and decryption returns `""`. |
| **Tamper-proof sessions** | Session cookies accept only the authenticated format. |
| **Tamper-proof bundle URLs** | The bundler accepts only the authenticated format and never reads files outside the app root / virtual directory. |
| **Safe uploads** | `parser.saveAs*()` sanitizes client file names, so uploads cannot escape the target directory. |
| **Hidden directories** | `hiddenDirectory` prefixes are matched case-insensitively (Windows/macOS file systems are case-insensitive). |
| **Path sanitizing** | `%`, `=`, `<`, `>`, `&` are stripped from request paths before routing, and `$root` / `$public` cannot be requested directly. |
| **Spoof-resistant client IP** | Forwarding headers are honoured only from trusted proxies; `req.isLocal` checks the real socket. |
| **Protection headers (opt-in)** | `server.setDefaultProtectionHeader(res)` sets `x-content-type-options`, `x-frame-options`, `referrer-policy`, `permissions-policy`, `cross-origin-*`, `frame-ancestors` CSP, and HSTS when `session.isSecure` is on. Customize the list with `defaultHeaders.addHeader()` / `deleteHeader()`. |

### Client IP and reverse proxies

`req.ip` / `getClientIp(req)` read `X-Real-IP` (then `X-Forwarded-For`) **only** when the directly
connected peer is a trusted proxy. `X-Forwarded-For` is read right to left, skipping trusted hops, so a
client cannot inject a fake address at the start of the list.

| `CW_TRUST_PROXY` | Proxy headers are trusted when the peer is… | Use when |
| --- | --- | --- |
| *(unset)* / `auto` | loopback, private (10/8, 172.16/12, 192.168/16, fc00::/7), link-local, or a pipe / unix socket (iisnode) | nginx / IIS on the same host or in the same private network (default) |
| `true` | anyone | the server is reachable **only** through your proxy and the proxy has a public address |
| `false` | nobody — always the socket address | the server is exposed directly to the internet |

You can also set it in code: `setTrustProxy(true | false | 'auto')`.
Use `getPeerIp(req)` when you need the address that actually opened the connection.

Your proxy must **set or overwrite** the header, otherwise a client can pass its own value through:

```nginx
proxy_set_header X-Real-IP       $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
```

### Upgrading: encryption format change

This release replaces the old AES-128-CBC format (no integrity check, fixed IV derived from the key)
with AES-256-GCM.

- **Users are signed out once.** Existing session cookies use the old format and are no longer accepted.
- **Bundle URLs regenerate automatically** (they are created at render time). Hard-coded `?g=` links
  copied from an older version stop working; regenerate them with `server.createBundle()`.
- **Stored ciphertext must use AES-256-GCM.** `Encryption.decrypt*` and
  `server.encryption.decrypt*` accept only the `v2.` format and return an empty string on failure.
  Migrate stored AES-128-CBC values with the previous release before upgrading.

```js
const sealed = server.encryption.encrypt(plain); // authenticated ciphertext with a v2. prefix
const fromClient = server.encryption.decryptUri(req.query.token); // empty string on failure
```

### Recommended practices

1. **Use long, random keys.** `encryptionKey` and `session.key` should be different, at least 32 random
   characters, and kept out of source control — e.g.
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
2. **Serve over HTTPS** and set `"session": { "isSecure": true }` (marks the session cookie `Secure`
   and enables HSTS in the protection headers).
3. **Send the protection headers on every response** — they are not added automatically:

   ```js
   app.prerequisites((req, res, next) => {
       server.setDefaultProtectionHeader(res);
       next();
   });
   ```
4. **Run in production mode:** `"isDebug": false`. Debug mode logs every request.
5. **Keep `hiddenDirectory` complete:** at least `/lib/`, `/config/`, `/template/`, `/web/` and any folder
   holding server code, configs, logs or uploads. Better still, keep such folders outside the public site root.
6. **Configure proxy trust** to match your deployment (above). Do not use `req.ip` or `req.isLocal` as
   the only check for anything sensitive.
7. **Validate and authorize every request.** Check `ctx.session.isAuthenticated` / `isInRole()` in each
   protected route, validate bodies (`schemaValidate`) and limit body and upload size with `setMaxBuffLength()`, `setMaxUploadSize()` and `setMaxFileSize()`.
8. **Never build file paths from user input.** Do not use `file.getFileName()`, query values or route
   params in paths without reducing them to a safe name first.
9. **Escape output.** Never write raw user input into HTML; escape it in templates.
10. **Do not redirect to user-supplied URLs** with `ctx.redirect()` unless they are on an allow-list.
11. **Keep dependencies updated** (`npm audit`) and run the server as an unprivileged user.

### Reporting a vulnerability

Please report security issues privately via
[GitHub security advisories](https://github.com/fsystech/cwserver/security/advisories/new)
rather than in public issues.

---

## Async API and deprecated callbacks

Everything that does I/O has a promise-based form; use these in new code. The old callback forms still work
(they are thin wrappers) but are marked `@deprecated`.

| Use | Instead of (deprecated) |
| --- | --- |
| `await parser.parseAsync()` | `parser.parse(cb)` |
| `await file.readAsync()` / `await file.saveAsAsync(path)` | `file.read(cb)` / `file.saveAs(path, cb)` |
| `await parser.saveAsAsync(dir)` | `parser.saveAs(dir, cb, onError)` |
| `fsw.statAsync`, `fsw.isExistsAsync`, `fsw.readJsonAsync`, `fsw.moveFileAsync`, `fsw.compareFileAsync` | `fsw.stat`, `fsw.isExists`, `fsw.readJson`, `fsw.moveFile`, `fsw.compareFile` |
| `fsw.mkdirAsyncx`, `fsw.rmdirAsync`, `fsw.copyFileAsync`, `fsw.copyDirAsync`, `fsw.unlinkAsync` | `fsw.mkdir`, `fsw.rmdir`, `fsw.copyFile`, `fsw.copyDir`, `fsw.unlink` |
| `await fileInfo.statAsync(path)` / `existsAsync(path)` | `fileInfo.stat(path, cb)` / `exists(path, cb)` |
| `await ctx.res.render(ctx, path)` | (was `void`) |

The callback style `errHandler` argument of the `fsw` wrappers is now optional.

---

## Performance notes

### Current numbers

One cwserver process handles **62,000-79,000 requests per second** on a desktop Core i7. That is 88-90% of
plain `node:http`, and 5-9% behind Fastify.

![Requests per second for node:http, Fastify and cwserver](benchmark/charts/throughput.svg)

| Connections | Response | `node:http` req/s | Fastify req/s | **cwserver** req/s | cwserver average latency | cwserver P99 latency |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 10 | Plain text | 79,814 | 77,804 | **70,973** | 0.14 ms | 0.30 ms |
| 10 | JSON | 80,454 | 77,484 | **72,265** | 0.14 ms | 0.26 ms |
| 100 | Plain text | 86,880 | 84,774 | **78,534** | 1.27 ms | 1.56 ms |
| 100 | JSON | 87,759 | 82,877 | **78,522** | 1.25 ms | 1.54 ms |
| 500 | Plain text | 82,669 | 80,390 | **72,979** | 6.70 ms | 8.47 ms |
| 500 | JSON | 80,812 | 76,390 | **72,422** | 6.90 ms | 8.26 ms |
| 1,000 | Plain text | 72,390 | 68,261 | **65,106** | 15.26 ms | 18.69 ms |
| 1,000 | JSON | 69,898 | 66,432 | **62,126** | 15.11 ms | 22.10 ms |

- **P99 latency:** within 0.04 ms of Fastify at 10 connections, and from 4% lower to 16% higher than Fastify's
  at 100 and above.
- **CPU:** every server used one full core. To go beyond one process, run several with Node's `cluster` module.
- **Memory:** 63-138 MB for cwserver, 76-113 MB for Fastify and 57-101 MB for `node:http`. cwserver used less than
  Fastify up to 500 connections.
- **Errors:** none on any server.

Measured on 2026-12-16 with Node.js 26.14.0, Fastify 5.12.10 and autocannon 9.0.0 on an Intel Core i7-13700
(32 GB, Windows 11), using cwserver 4.1.4. Each number is the median of three 10-second runs. The
responses are tiny, so this shows framework overhead; an application that queries a database will see much
smaller differences.

The [benchmark report](benchmark/README.md) has the latency, CPU and memory charts, the full method, the raw
results and the scripts to run it yourself.

> JSON responses smaller than `COMPRESSION_THRESHOLD` (8 KiB by default) are sent uncompressed even when
> you pass `'gzip'`, so a gzip benchmark needs a payload above that size.

### 4.1.4 compared with 4.1.3

Version 4.1.4 handles about twice as many requests per second as 4.1.3, with much lower P99 latency and about
half the memory.

| Connections | Response | 4.1.3 req/s | 4.1.4 req/s | 4.1.3 P99 | 4.1.4 P99 | 4.1.3 memory | 4.1.4 memory |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | Plain text | 38,288 | **76,616** | 11.02 ms | **1.69 ms** | 150 MB | **73 MB** |
| 100 | JSON | 37,628 | **76,592** | 11.58 ms | **1.65 ms** | 155 MB | **73 MB** |
| 500 | Plain text | 36,024 | **71,662** | 36.58 ms | **9.58 ms** | 180 MB | **97 MB** |
| 500 | JSON | 36,252 | **71,248** | 33.89 ms | **9.88 ms** | 181 MB | **97 MB** |

Measured on 2026-12-16 on the same PC and with the same scripts as the table above, using the 4.1.3 package from
npm. Each number is the median of three 8-second runs, which is why the 4.1.4 figures differ slightly from that
table. There were no errors.

The gains come from:

- **Native `async`/`await`.** The build targets ES2021 instead of ES6, so async functions are no longer
  rewritten as generators.
- **One socket write per response.** String and JSON bodies are sent as they are, so Node joins them with
  the headers.
- **Less work per request.** There is no context registry, and the response `close` listener is added only
  in debug mode.
- **Shorter garbage collection pauses.** `ctx.next` is built only when a handler reads it, and no longer stored
  on every context. Finished requests are freed sooner.
- **Cheaper lookups.** Plain paths skip the full URL parser, and MIME types are cached.

### Earlier optimization pass

Measured with `autocannon` (64 connections, 2 vCPU container, production config `isDebug: false`),
before → after the optimization work. These figures come from a different machine, so don't compare
them with the tables above.

| Scenario | Before | After |
| --- | ---: | ---: |
| Template page (`#extends`, `{= =}`) | ~530 req/s | ~8 000 req/s |
| Error page (404) | ~530 req/s | ~8 500 req/s |
| Static file, no gzip | ~2 900 req/s | ~9 000 req/s |
| JSON response, gzip | ~8 300 req/s | ~15 000 req/s |
| `POST` JSON + body parser | ~4 700 req/s | ~8 000 req/s |

What changed:

- **Templates are compiled once.** A cached script template used to be recompiled in a new `vm` context on every request; the compiled function is now kept in memory (`useFullOptimization`) and reused. In `template.cacheType = "FILE"` mode with `useFullOptimization: false` the `.cach` file is now actually picked up instead of being rewritten on every request.
- **Small static files are served from memory** when `useFullOptimization` is on (≤ 512 KiB each, at most 512 files), like the gzip cache already was.
- **On-the-fly compression is cheaper.** Per-request gzip streams use the default level instead of level 9, and dynamic brotli uses quality 4 instead of 11 (override with `DEFAULT_BROTLI_QUALITY`, 0-11). Pre-compressed cache files are still written with maximum compression.
- **Request ids are cheap.** `Util.guid()` (called once per request for `req.id`) and `Util.UUID()` use `crypto.randomUUID()` (~11× faster than the old regex/`Math.random` builder).
- **Client IP resolution is ~2.5-9× faster.** `parseIp` has a fast path for `::ffff:a.b.c.d` (what Node reports for every IPv4 client on a dual-stack listener) and caches IPv6 canonicalization (bounded).
- **Request path sanitizing** (`escapePath`) is a single regex pass instead of five (~4× faster).
- **Routing:** `:param` positions are computed once per route instead of on every matched request.
- **Static files:** the gzip cache-file path (MD5 + path resolution) is memoized (bounded).
- **The "file not found" stat cache is bounded** (1 024 entries); random 404 URLs can no longer grow it forever.
- **Fix:** compressed JSON responses keep the status code you set (`res.status(404).json(data, 'gzip')` used to be sent as `200`).

### Bug fixes in this release

| Area | Before | Now |
| --- | --- | --- |
| `res.statusCode` | Read as `0` when no status was set, so `res.end()` without `status()` and `ctx.sendBadRequest("text")` threw `Invalid status code: 0` | Defaults to `200`, like Node's `ServerResponse` |
| `res.cookie()` | Silently dropped an existing `Set-Cookie` header that had been set as a plain string | Keeps it and appends the new cookie |
| Router | The fast path compared the first segment case-sensitively, so `/U/9/z` missed a `/u/:id/*` route that the slow path would match | Case-insensitive throughout |
| Template / static rendering | `controller` did not `await` `renderAsync`, so render errors escaped the request's error handling | Awaited; errors reach `ctx.transferError` |
| `toResponseTime()` | Local time labelled `GMT`, with wrong day/month names (e.g. Sunday as `Mon`) | `Date.prototype.toUTCString()` — a valid RFC 7231 date |
| `IBodyParser` typings | `saveAsAsync(dir)` existed at runtime but not on the interface | Declared |
| Project template | The scaffolded `app.config.json` had `staticFile.reValidate`, which `schema.json` rejects, so a fresh `createProjectTemplate()` project would not start | Removed; a test now checks both shipped configs against the schema |

---

## Public API

Everything below is exported from the package root (`require('cwserver')` / `import … from 'cwserver'`).

| Export | Kind | Purpose |
| --- | --- | --- |
| `initilizeServer(appRoot, wwwName?)` | function | Load config and create the server (`IAppUtility`) |
| `registerView(fn)` | function | Register a view module |
| `App(useRequestBegain?)` | function | Low-level HTTP application |
| `createProjectTemplate(opts)` | function | Scaffold a new project |
| `getBodyParser(req, tempDir?)` | function | Body / multipart parser |
| `socketInitilizer`, `wsClient` | function | Socket.IO integration |
| `Session`, `SessionSecurity` | class | Session model and IP binding |
| `Encryption`, `ServerEncryption` | class | AES, hex, URI, MD5 helpers |
| `HttpCache`, `HttpMimeHandler`, `Streamer` | class | Caching headers, static rendering, range streaming |
| `FileInfoCacheHandler`, `FileDescription` | class | File existence/stat cache |
| `Util` | class | `guid`, `UUID`, `extend`, `clone`, `isPlainObject`, `sendResponseAsync`, … |
| `fsw` | namespace | Async/sync file-system helpers (`mkdirSync`, `copyDirSync`, `readJsonSync`, …) |
| `Logger`, `ShadowLogger`, `ConsoleColor`, `LogTime` | class | Logging |
| `parseCookie`, `getMimeType`, `setMimeType`, `defaultHeaders` | function / const | Helpers |
| `getClientIp`, `getPeerIp`, `parseIp` | function | Client IP (proxy-aware), raw socket peer IP, IP normalization |
| `setTrustProxy`, `getTrustProxy` | function | Proxy trust policy (overrides `CW_TRUST_PROXY`) |
| `readAppVersion`, `appVersion` | function / const | Package version |
| `IContext`, `IRequest`, `IResponse`, `IApplication`, `IController`, `ICwServer`, `ISession`, `IBodyParser`, `IPostedFileInfo`, … | types | TypeScript types |

---

## TypeScript

```ts
import { registerView, type IApplication, type IController, type ICwServer, type IContext } from 'cwserver';

registerView(async (app: IApplication, controller: IController, server: ICwServer) => {
    controller.get('/health', async (ctx: IContext) => {
        ctx.res.json({ ok: true });
        ctx.next(200);
    });
});
```

---

## Repository layout

```
cwserver/
├── index.ts              # public exports
├── lib/                  # framework source (TypeScript)
├── test/                 # mocha test suite
├── benchmark/            # HTTP benchmark: scripts, results and report
├── dist/                 # compiled output + project_template
│   └── project_template/ # files copied by createProjectTemplate()
├── schema.json           # JSON schema for app.config.json
├── mime-types.json       # MIME table
└── clean.js              # build helper (cleans dist before tsc)
```

### `lib/` at a glance

| File | Responsibility |
| --- | --- |
| `server-core.ts` | `App()` — HTTP pipeline, events, shutdown |
| `server.ts` | `initilizeServer`, `CwServer`, config model, sessions, virtual dirs, error pages |
| `app-controller.ts`, `app-router.ts` | Controller route tables and route matching |
| `app-view.ts` | `registerView` |
| `context.ts` | Per-request `IContext` |
| `request.ts`, `response.ts` | Extended `IncomingMessage` / `ServerResponse` (`inject.ts` patches the prototypes) |
| `body-parser.ts`, `multipart-data-reader.ts`, `dicer.ts`, `posted-file-info.ts`, `data-Parser.ts` | Body and multipart parsing |
| `session.ts`, `encryption.ts` | Sessions and crypto |
| `app-template.ts`, `app-template-ctx.ts` | Template engine |
| `app-bundler.ts` | Resource bundler |
| `http-mime.ts`, `http-mime-types.ts`, `http-cache.ts`, `http-status*.ts`, `default-headers.ts`, `web-streamer.ts`, `file-info.ts` | Static files, caching and HTTP helpers |
| `ws.ts` | Socket.IO integration |
| `logger.ts`, `fsw.ts`, `help.ts`, `app-util.ts`, `app-static.ts`, `app-global.ts` | Logging, file system and shared utilities |
| `schema-validator.ts` | Config validation |
| `project-template.ts` | Project scaffolder |
| `db-type.ts` | Database module types (`IoResult`, `QResult`, `QueryResult`) |

---

## Development

```bash
git clone https://github.com/fsystech/cwserver.git
cd cwserver
npm install

npm run build        # clean dist + tsc
npm run lint         # tslint
npm test             # run the whole suite (mocha + ts-node)
npm run test:cov     # same, with nyc coverage (text summary + html in ./coverage)
```

The project compiles as CommonJS with `"module": "node16"` / `"moduleResolution": "node16"`, which
works with TypeScript 5.x and 6.x (TypeScript 6 deprecates the old `"node"` resolution).
Consumers can use `node16`, `nodenext` or `bundler` resolution.

---

## Test suite

Tests live in [`test/`](test) and run with **mocha + ts-node**, using `expect` for assertions,
`superagent` / `fetch` for HTTP calls and `socket.io-client` for sockets. All options are in
[`.mocharc.json`](.mocharc.json) (`sort: true`, `check-leaks`, 10 s timeout), so plain `npx mocha`
works. The run ends by itself — no `--exit` flag; a hanging run means a test left a server open.

```
test/
├── support/                 # shared helpers, no tests
│   ├── env.ts               # NODE_ENV=test, TASK_TYPE=TEST, SCRIPT=TS (loaded via .mocharc.json)
│   ├── server.ts            # shared server state, HTTP helpers (http.get/post/…), withPatch, asProduction, retry
│   ├── assert.ts            # shouldBeError / shouldNotError / expectThrow / expectReject
│   ├── test-view.ts         # views registered for the run (upload, cookie, session, ctx API, error endpoints)
│   └── socket-client.ts     # Socket.IO client definitions (valid and deliberately invalid)
├── integration/             # one real server, booted once, exercised over HTTP — run in file order
│   ├── 00-bootstrap.spec.ts        # project template, initilizeServer() errors, startup
│   ├── 10-routing.spec.ts          # router, controller registration, sessions
│   ├── 20-template.spec.ts         # GET + template engine (MEM/FILE cache, #extends, script blocks)
│   ├── 30-bundler.spec.ts          # bundler caches and error cases
│   ├── 40-body-parser.spec.ts      # json / urlencoded / multipart, async uploads
│   ├── 50-static.spec.ts           # MIME, ETag/304, compression, virtual dirs, ranges, socket.io, echo
│   ├── 60-response.spec.ts         # gzip/br, ctx API, error pages, production and API mode
│   ├── 70-controller-reset.spec.ts
│   ├── 80-server-utility.spec.ts   # config validation, logger, schema validator, fsw on the project
│   └── 99-finalize.spec.ts         # shutdown and cleanup
└── unit/                    # no shared server; each test builds what it needs
    ├── core.spec.ts         # Util, app-static, Session, HttpCache, MIME, router, inject, exports
    ├── server-core.spec.ts  # standalone App(): routing, events, listen/shutdown, env-driven settings
    ├── security.spec.ts     # Encryption (GCM and unsupported-format rejection), form sanitizing, client-IP / proxy trust
    ├── multipart.spec.ts    # PostedFileInfo, MultipartDataReader, DataParser
    └── fsw.spec.ts          # file-system helpers on temp dirs
```

Notes for contributors:

- **One server per process.** `initilizeServer()` can run only once, so all integration specs share
  the server from `support/server.ts`. The numeric prefixes fix the order; add new HTTP tests to the
  matching file instead of booting a second server.
- **Changing config inside a test:** use `withPatch(target, patch, fn)` (or `asProduction` /
  `withFullOptimization`). They restore the original values even when the test fails.
- **Checking that an error really fires:** run with `DEBUG_THROW=1` and `shouldBeError` prints
  every thrown message — handy to confirm that a test fails for the reason it claims to.

Current coverage (`npm run test:cov`): **~97 % statements, ~93 % branches, ~99 % functions,
~97 % lines** (257 tests). `lib/project-template.ts` and `lib/dicer.ts` are excluded in
[`.nycrc`](.nycrc). Most of what is left uncovered is race guards (`ctx.isDisposed` after the client
disconnected) and code that only runs under iisnode.

---

## Contributing

Issues and pull requests are welcome at <https://github.com/fsystech/cwserver/issues>.
Please run `npm run lint` and `npm test` before opening a pull request, and add a test for every bug fix.

---

## License

[MIT](LICENSE) © FSys Tech Ltd.

Maintained by [FSys Tech Ltd.](https://github.com/fsystech)
