// usage: node servers.js <node|fastify|cwserver> <port>
// Started by run.js. Every server sends the same body, status and content type.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const [, , name, portArg] = process.argv;
const port = Number(portArg);
const TEXT = 'Hello, World!';
const JSON_BODY = () => ({ message: 'Hello, World!' }); // new object per request, serialized per request

const ready = () => {
  // CPU and memory are read inside the server process, every 500 ms.
  let cpu = process.cpuUsage(), t = performance.now();
  setInterval(() => {
    const c = process.cpuUsage(cpu), n = performance.now();
    process.send({ at: Date.now(), cpu: (c.user + c.system) / 10 / (n - t), rss: process.memoryUsage.rss() });
    cpu = process.cpuUsage(); t = n;
  }, 500);
  process.send('ready');
};

const servers = {
  node() {
    require('node:http').createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/text') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': Buffer.byteLength(TEXT) });
        return res.end(TEXT);
      }
      if (req.method === 'GET' && req.url === '/json') {
        const body = JSON.stringify(JSON_BODY());
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
        return res.end(body);
      }
      res.writeHead(404).end();
    }).listen(port, '127.0.0.1', ready);
  },
  fastify() {
    const app = require('fastify')({ logger: false });
    app.get('/text', async (req, reply) => { reply.type('text/plain; charset=utf-8'); return TEXT; });
    app.get('/json', async () => JSON_BODY()); // no response schema, so it uses JSON.stringify like the others
    app.listen({ port, host: '127.0.0.1' }).then(ready);
  },
  cwserver() {
    const cw = require(path.resolve(__dirname, process.env.CWSERVER_PATH || '..'));
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cwbench-'));
    cw.createProjectTemplate({ appRoot: root, projectRoot: 'web', force: true, isTest: true });
    const file = path.join(root, 'web/config/app.config.json');
    const c = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    Object.assign(c, { isDebug: false, views: [], useFullOptimization: true });
    c.hostInfo.port = port;
    if (!c.encryptionKey) c.encryptionKey = 'x'.repeat(32);
    fs.writeFileSync(file, JSON.stringify(c));
    cw.registerView((app, controller) => {
      controller
        .get('/text', async ctx => ctx.res.type('text').send(TEXT))
        .get('/json', async ctx => ctx.res.json(JSON_BODY()));
    });
    cw.initilizeServer(root, 'web').initAsync().then(app => app.listen(port, ready));
    process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
  }
};
process.on('message', m => m === 'stop' && process.exit(0));
servers[name]();
