// node run.js   -> results.json (raw, every run)
const { fork, execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const http = require('node:http');
const { BroadcastChannel } = require('node:worker_threads');
const autocannon = require('autocannon');
const E = process.env;
const SERVERS = ['node', 'fastify', 'cwserver'], ROUTES = ['text', 'json'];
const CONNECTIONS = (E.CONNS || '10,100,500,1000').split(',').map(Number);
const ROUNDS = +(E.ROUNDS || 3), WARMUP = +(E.WARMUP || 3), DURATION = +(E.DURATION || 10), WORKERS = +(E.WORKERS || 5);
const OUT = path.join(__dirname, E.OUT || 'results.json');
const SERVER_CPUS = 0x000f, CLIENT_CPUS = 0xfff0; // Windows: keep server and load generator on separate P-cores

const pin = (pid, mask) => {
  if (process.platform !== 'win32') return false;
  execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).ProcessorAffinity=${mask}`]);
  return true;
};
const get = url => new Promise((ok, no) => http.get(url, { agent: false }, r => {
  let b = ''; r.on('data', d => b += d).on('end', () => ok({ status: r.statusCode, headers: r.headers, body: b }));
}).on('error', no));
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const merge = parts => {
  const n = parts.reduce((a, p) => a + p.n, 0);
  return {
    n, errors: parts.reduce((a, p) => { for (const k in p.errors) a[k] = (a[k] || 0) + p.errors[k]; return a; }, {}), avg: parts.reduce((a, p) => a + p.sum, 0) / n, max: Math.max(...parts.map(p => p.max)),
    pct(q) { // upper edge of the bucket that holds the q-th response, in ms
      let seen = 0;
      for (let i = 0; i < parts[0].counts.length; i++) { for (const p of parts) seen += p.counts[i]; if (seen >= q * n) return (i + 1) / 100; }
    }
  };
};
const EXPECT = { text: 'Hello, World!', json: '{"message":"Hello, World!"}' };

async function one(server, route, connections, port) {
  const child = fork(path.join(__dirname, 'servers.js'), [server, port], { env: { ...E, NODE_ENV: 'production' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const samples = [];
  await new Promise((ok, no) => { child.on('message', m => m === 'ready' ? ok() : samples.push(m)); child.once('exit', c => no(new Error(`${server} exited ${c}`))); });
  pin(child.pid, SERVER_CPUS);
  const url = `http://127.0.0.1:${port}/${route}`;
  const check = await get(url);
  if (check.status !== 200 || check.body !== EXPECT[route]) throw new Error(`${server} ${route}: ${JSON.stringify(check)}`);
  const load = duration => autocannon({ url, connections, duration, workers: WORKERS, pipelining: 1, timeout: 10, setupClient: path.join(__dirname, 'latency.js') });
  await load(WARMUP);
  const hists = new Map(), channel = new BroadcastChannel('latency');
  channel.onmessage = e => hists.set(e.data.threadId, e.data);
  const t0 = Date.now(), r = await load(DURATION), t1 = Date.now();
  channel.close();
  const lat = merge([...hists.values()]);
  const used = samples.filter(s => s.at > t0 + 2000 && s.at < t1 - 1500);
  child.removeAllListeners('exit');
  await new Promise(ok => { child.once('exit', ok); child.send('stop'); });
  return {
    server, route, connections,
    rps: r.requests.average, rpsStddev: r.requests.stddev, total: r.requests.total, seconds: r.duration,
    latAvg: lat.avg, latP50: lat.pct(0.5), latP99: lat.pct(0.99), latMax: lat.max, latSamples: lat.n,
    autocannonLatency: { average: r.latency.average, p99: r.latency.p99 },
    cpu: median(used.map(s => s.cpu)), rssMB: median(used.map(s => s.rss)) / 1048576, rssPeakMB: Math.max(...used.map(s => s.rss)) / 1048576,
    errors: r.errors, errorCodes: lat.errors, timeouts: r.timeouts, non2xx: r.non2xx, headers: check.headers
  };
}
(async () => {
  const pinned = pin(process.pid, CLIENT_CPUS);
  const v = n => JSON.parse(fs.readFileSync(path.join(__dirname, n, 'package.json'))).version;
  const out = {
    meta: {
      started: new Date().toISOString(), node: process.version, os: `${os.version()} ${os.release()}`, cpu: os.cpus()[0].model, logicalCpus: os.cpus().length, memGB: +(os.totalmem() / 2 ** 30).toFixed(1),
      fastify: v('node_modules/fastify'), autocannon: v('node_modules/autocannon'), cwserver: E.CW_REF || v(E.CWSERVER_PATH || '..'), pinned, ROUNDS, WARMUP, DURATION, WORKERS
    }, runs: []
  };
  let port = 18100;
  for (let round = 0; round < ROUNDS; round++)
    for (const connections of CONNECTIONS) for (const route of ROUTES)
      for (let i = 0; i < SERVERS.length; i++) { // rotate the order so no server always goes first
        const r = await one(SERVERS[(i + round) % SERVERS.length], route, connections, port++);
        out.runs.push({ round: round + 1, ...r });
        fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
        console.log(round + 1, r.server.padEnd(8), r.route, String(r.connections).padStart(4), Math.round(r.rps), 'req/s', r.latAvg.toFixed(2), 'ms p99', r.latP99.toFixed(2), 'cpu', r.cpu.toFixed(0), 'rss', r.rssMB.toFixed(0), 'err', r.errors, r.timeouts, r.non2xx, JSON.stringify(r.errorCodes));
      }
  out.meta.finished = new Date().toISOString();
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
