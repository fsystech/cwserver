// autocannon stores latency as whole milliseconds. This hook runs in each autocannon worker and counts the
// same response times in 10-microsecond buckets, then sends the running totals to run.js twice a second.
const { BroadcastChannel, threadId } = require('node:worker_threads');
const BUCKETS = 50000; // 0 to 500 ms; anything slower lands in the last bucket
const counts = new Uint32Array(BUCKETS);
const errors = {}; // connection error code -> count
let n = 0, sum = 0, max = 0;
const channel = new BroadcastChannel('latency');
setInterval(() => channel.postMessage({ threadId, counts, n, sum, max, errors }), 500).unref();
channel.unref();
module.exports = client => client.on('connError', e => { const k = e.code || e.message; errors[k] = (errors[k] || 0) + 1; }).on('response', (status, bytes, ms) => {
  n++; sum += ms; if (ms > max) max = ms;
  counts[Math.min(BUCKETS - 1, Math.floor(ms * 100))]++;
});
