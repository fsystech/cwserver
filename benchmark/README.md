# cwserver HTTP benchmark

This benchmark compares cwserver with [Fastify](https://fastify.dev) and plain `node:http`, using plain-text and JSON responses at 10, 100, 500 and 1,000 concurrent connections.

Every number here was measured. The raw output of all 72 runs is in [results.json](results.json).

## Summary

- **Throughput:** cwserver served 62,000–75,000 requests per second from one process. That is 84–91% of plain `node:http`, and 5–14% behind Fastify.
- **Average latency:** cwserver stayed close to the others, at 0.13 ms with 10 connections and about 15 ms with 1,000.
- **P99 latency:** cwserver matched the others at 10 connections. At 100 and 500 connections its P99 was 1.5 to 2 times Fastify's. At 1,000 connections it was higher than Fastify's for text and lower for JSON.
- **CPU:** every server used one full core, so these are the limits of a single process.
- **Memory:** cwserver used 133–169 MB, against 75–116 MB for Fastify and 58–101 MB for `node:http`.
- **Errors:** cwserver and Fastify had none. `node:http` had 197 refused connections in one run (see [Errors](#errors)).

![Requests per second](charts/throughput.svg)

![Average latency](charts/latency-average.svg)

![P99 latency](charts/latency-p99.svg)

![Server CPU](charts/cpu.svg)

![Server memory](charts/memory.svg)

## Full results

Each value is the median of three runs. "Range" is the lowest and highest requests per second of the three. "Errors" is the total over all three.

<!-- results:start -->
### Plain text

| Connections | Server | Requests/s | Range | vs node:http | Avg latency (ms) | P99 latency (ms) | CPU | Memory (MB) | Errors |
|--:|---|--:|--:|--:|--:|--:|--:|--:|--:|
| 10 | node:http | 83,372 | 81,463–83,983 | 100% | 0.119 | 0.240 | 100% | 58 | 0 |
| 10 | Fastify | 80,346 | 79,610–81,085 | 96% | 0.123 | 0.220 | 100% | 75 | 0 |
| 10 | cwserver | 75,200 | 75,052–75,215 | 90% | 0.132 | 0.200 | 100% | 133 | 0 |
| 100 | node:http | 86,193 | 84,320–86,292 | 100% | 1.16 | 1.44 | 100% | 69 | 0 |
| 100 | Fastify | 82,003 | 80,823–83,872 | 95% | 1.20 | 1.72 | 100% | 78 | 0 |
| 100 | cwserver | 74,701 | 73,043–79,124 | 87% | 1.31 | 2.63 | 100% | 145 | 0 |
| 500 | node:http | 82,097 | 78,810–82,941 | 100% | 6.09 | 8.47 | 100% | 91 | 0 |
| 500 | Fastify | 79,613 | 79,283–80,128 | 97% | 6.14 | 7.70 | 100% | 103 | 0 |
| 500 | cwserver | 68,832 | 64,258–69,833 | 84% | 7.16 | 14.76 | 100% | 155 | 0 |
| 1,000 | node:http | 73,261 | 70,285–74,323 | 100% | 12.70 | 16.33 | 100% | 101 | 197 |
| 1,000 | Fastify | 69,202 | 65,312–69,734 | 94% | 14.20 | 21.89 | 100% | 109 | 0 |
| 1,000 | cwserver | 62,149 | 58,115–68,261 | 85% | 15.26 | 29.40 | 100% | 169 | 0 |

### JSON

| Connections | Server | Requests/s | Range | vs node:http | Avg latency (ms) | P99 latency (ms) | CPU | Memory (MB) | Errors |
|--:|---|--:|--:|--:|--:|--:|--:|--:|--:|
| 10 | node:http | 79,607 | 79,363–82,202 | 100% | 0.125 | 0.220 | 100% | 58 | 0 |
| 10 | Fastify | 78,240 | 78,164–78,391 | 98% | 0.127 | 0.240 | 100% | 76 | 0 |
| 10 | cwserver | 72,160 | 71,552–73,405 | 91% | 0.137 | 0.230 | 100% | 137 | 0 |
| 100 | node:http | 83,843 | 83,462–84,215 | 100% | 1.19 | 1.57 | 97% | 69 | 0 |
| 100 | Fastify | 82,144 | 81,562–82,522 | 98% | 1.22 | 1.59 | 100% | 78 | 0 |
| 100 | cwserver | 71,567 | 70,317–74,522 | 85% | 1.36 | 2.85 | 100% | 140 | 0 |
| 500 | node:http | 79,072 | 75,284–81,940 | 100% | 6.22 | 9.31 | 100% | 91 | 0 |
| 500 | Fastify | 78,995 | 73,082–79,763 | 100% | 6.20 | 8.17 | 100% | 103 | 0 |
| 500 | cwserver | 68,690 | 68,082–69,270 | 87% | 6.92 | 15.82 | 100% | 165 | 0 |
| 1,000 | node:http | 72,986 | 71,878–73,990 | 100% | 12.97 | 15.88 | 100% | 101 | 0 |
| 1,000 | Fastify | 69,005 | 66,979–71,552 | 95% | 13.46 | 22.61 | 100% | 116 | 0 |
| 1,000 | cwserver | 65,664 | 64,630–66,565 | 90% | 14.55 | 19.55 | 100% | 167 | 0 |

<!-- results:end -->

### Errors

The 197 errors were all `ECONNREFUSED`, from one `node:http` run (plain text, 1,000 connections, round 2). autocannon opens all its connections at the same moment, and some were refused before the server accepted them. autocannon then retried. In shorter trial runs before this benchmark, cwserver had refused connections at 1,000 connections too, so this comes from the connection burst and not from one framework. No run had a timeout or a response outside the 2xx range.

## Test setup

| | |
|---|---|
| Date | 16 December 2026 |
| CPU | Intel Core i7-13700 (16 cores, 24 threads) |
| Memory | 32 GB |
| Operating system | Windows 11 Pro 10.0.26300 |
| Node.js | 26.14.0 |
| cwserver | `master-upgrade` branch, commit `93ee5db` |
| Fastify | 5.12.10 |
| autocannon (load generator) | 9.0.0 |

### What is the same for every server

- **Responses:** `/text` returns `Hello, World!` (13 bytes) and `/json` returns `{"message":"Hello, World!"}` (27 bytes). Status, content type, content length and the other headers match, apart from the letter case of `utf-8`. The script checks the status and body before each run.
- **JSON:** the object is created and serialized on every request. Fastify has no response schema, so it uses `JSON.stringify` like the others.
- **Process:** one process, started fresh for every run with `NODE_ENV=production` and no request logging.
- **Load:** keep-alive connections without pipelining, from 5 autocannon worker threads.
- **Timing:** 3 seconds of warm-up, then 10 seconds measured, three times. The order of the servers changes every round.
- **CPU separation:** on Windows, the server is pinned to logical CPUs 0–3 and the load generator to 4–15, so they don't compete.

### How each number is measured

| Number | Method |
|---|---|
| Requests/s | autocannon's average of its one-second samples |
| Latency | autocannon's own response times, counted in 10 µs steps by [latency.js](latency.js). autocannon's report rounds them down to whole milliseconds, which is too coarse at 10 connections |
| CPU | `process.cpuUsage()` inside the server every 500 ms, as a percentage of one core; median |
| Memory | `process.memoryUsage.rss()` inside the server every 500 ms; median |
| Errors | connection errors, timeouts and non-2xx responses reported by autocannon |

## Run it yourself

The benchmark loads cwserver from the parent folder, which uses `dist/`. Build first, or you will measure old code:

```sh
npm install
npm run build
cd benchmark
npm install
npm run bench     # about 18 minutes; overwrites results.json
npm run report    # redraws the charts and the tables in this file
```

Close other programs while it runs. `npm run report` does not change the summary, the Errors section or the test setup above, so update those by hand after a new run.

Settings are environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `CONNS` | `10,100,500,1000` | Connection levels |
| `ROUNDS` | `3` | Runs per combination |
| `WARMUP` | `3` | Warm-up seconds |
| `DURATION` | `10` | Measured seconds |
| `WORKERS` | `5` | autocannon worker threads. Every connection level should divide evenly by this |
| `OUT` | `results.json` | Result file |
| `CWSERVER_PATH` | `..` | cwserver package to test |
| `CW_REF` | package version | Version label stored in the results |

A quick check in PowerShell that keeps the saved results:

```powershell
$env:CONNS='10'; $env:ROUNDS='1'; $env:DURATION='5'; $env:OUT='quick.json'; npm run bench
```

## Files

| File | Purpose |
|---|---|
| [servers.js](servers.js) | The three servers |
| [run.js](run.js) | Starts each server, applies the load and saves the results |
| [latency.js](latency.js) | Records latency inside the autocannon workers |
| [report.js](report.js) | Draws the charts and fills in the tables |
| [results.json](results.json) | Raw results of all 72 runs |
| [charts/](charts) | The charts as SVG |

## Limits of this benchmark

- **Tiny responses:** this measures framework overhead. In an application that queries a database, the differences will be much smaller.
- **One machine:** the server and the load generator share a PC and use the loopback network. Results on Linux or over a real network will differ.
- **Small gaps:** with three runs each, treat differences of a few percent as noise. Check the range before drawing a conclusion. P99 varies more between runs than throughput does.
- **End of each run:** the latency counts miss up to the last half second, so they cover 94–100% of the responses.
