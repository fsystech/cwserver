// node report.js   reads results.json, writes charts/*.svg and the tables between the markers in README.md
const fs = require('node:fs'), path = require('node:path');
const at = f => path.join(__dirname, f);
const { meta, runs } = JSON.parse(fs.readFileSync(at(process.env.OUT || 'results.json'), 'utf8'));
const SERVERS = [['node', 'node:http', '#257de0'], ['fastify', 'Fastify', '#f47230'], ['cwserver', 'cwserver', '#00b894']];
const ROUTES = [['text', 'Plain text'], ['json', 'JSON']];
const CONNS = [...new Set(runs.map(r => r.connections))];
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const of = (s, r, c) => runs.filter(x => x.server === s && x.route === r && x.connections === c);
const val = (s, r, c, k) => median(of(s, r, c).map(x => x[k]));
const int = n => Math.round(n).toLocaleString('en-US'), ms = n => n < 1 ? n.toFixed(3) : n.toFixed(2);

const CHARTS = [
  ['throughput', 'rps', 'Requests per second', 'Higher is better', int, true],
  ['latency-average', 'latAvg', 'Average latency (ms)', 'Lower is better. Each connection level has its own scale', ms, false],
  ['latency-p99', 'latP99', 'P99 latency (ms)', 'Lower is better. Each connection level has its own scale', ms, false],
  ['cpu', 'cpu', 'Server CPU (% of one core)', '100% means one core is fully used', n => n.toFixed(0) + '%', true],
  ['memory', 'rssMB', 'Server memory (RSS, MB)', 'Lower is better', int, true]
];
const FONT = 'font-family="system-ui,-apple-system,Segoe UI,sans-serif"';
function chart([file, key, title, note, fmt, shared]) {
  const W = 860, left = 110, colW = 360, gap = 24, barMax = 270, bar = 16, rowH = 3 * (bar + 2) + 22, top = 112;
  const H = top + CONNS.length * rowH + 14;
  const rowMax = c => Math.max(...SERVERS.flatMap(([s]) => ROUTES.map(([r]) => val(s, r, c, key))));
  const all = Math.max(...CONNS.map(rowMax));
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${title}" ${FONT}>`,
  `<rect width="${W}" height="${H}" fill="#ffffff"/>`,
  `<text x="16" y="30" font-size="19" font-weight="600" fill="#191919">${title}</text>`,
  `<text x="16" y="50" font-size="13" fill="#666666">${note}. Median of ${meta.ROUNDS} runs.</text>`];
  let lx = 16;
  for (const [, label, color] of SERVERS) { o.push(`<rect x="${lx}" y="64" width="12" height="12" rx="2" fill="${color}"/><text x="${lx + 18}" y="75" font-size="13" fill="#191919">${label}</text>`); lx += 34 + label.length * 8; }
  ROUTES.forEach(([, label], i) => o.push(`<text x="${left + i * (colW + gap)}" y="102" font-size="14" font-weight="600" fill="#191919">${label}</text>`));
  CONNS.forEach((c, ci) => {
    const y = top + ci * rowH, mid = y + 3 * (bar + 2) / 2;
    o.push(`<text x="16" y="${mid + 1}" font-size="15" font-weight="600" fill="#191919">${int(c)}</text><text x="16" y="${mid + 17}" font-size="12" fill="#666666">connections</text>`);
    ROUTES.forEach(([r], ri) => {
      const x = left + ri * (colW + gap);
      SERVERS.forEach(([s, label, color], si) => {
        const v = val(s, r, c, key), w = Math.max(4, v / (shared ? all : rowMax(c)) * barMax), by = y + si * (bar + 2);
        o.push(`<path d="M${x} ${by}h${(w - 4).toFixed(1)}q4 0 4 4v${bar - 8}q0 4 -4 4h-${(w - 4).toFixed(1)}z" fill="${color}"><title>${label}, ${c} connections: ${fmt(v)}</title></path>`,
          `<text x="${(x + w + 7).toFixed(1)}" y="${by + 12.5}" font-size="13" fill="#191919">${fmt(v)}</text>`);
      });
      o.push(`<path d="M${x} ${y - 3}v${3 * (bar + 2) + 4}" stroke="#c2c2c2"/>`);
    });
  });
  fs.writeFileSync(at(`charts/${file}.svg`), o.join('\n') + '\n</svg>\n');
}
fs.mkdirSync(at('charts'), { recursive: true });
CHARTS.forEach(chart);

const tables = ROUTES.map(([r, label]) => [`### ${label}`, '',
  '| Connections | Server | Requests/s | Range | vs node:http | Avg latency (ms) | P99 latency (ms) | CPU | Memory (MB) | Errors |',
  '|--:|---|--:|--:|--:|--:|--:|--:|--:|--:|',
...CONNS.flatMap(c => SERVERS.map(([s, name]) => {
  const a = of(s, r, c), rps = a.map(x => x.rps), errs = a.reduce((n, x) => n + x.errors + x.non2xx, 0); // autocannon's errors already include timeouts
  return `| ${int(c)} | ${name} | ${int(median(rps))} | ${int(Math.min(...rps))}–${int(Math.max(...rps))} | ${(val(s, r, c, 'rps') / val('node', r, c, 'rps') * 100).toFixed(0)}% | ${ms(val(s, r, c, 'latAvg'))} | ${ms(val(s, r, c, 'latP99'))} | ${val(s, r, c, 'cpu').toFixed(0)}% | ${int(val(s, r, c, 'rssMB'))} | ${int(errs)} |`;
})), ''].join('\n')).join('\n');
if (fs.existsSync(at('README.md'))) {
  const md = fs.readFileSync(at('README.md'), 'utf8');
  fs.writeFileSync(at('README.md'), md.replace(/(<!-- results:start -->)[\s\S]*(<!-- results:end -->)/, (_, a, b) => `${a}\n${tables}\n${b}`));
}
console.log(tables);
