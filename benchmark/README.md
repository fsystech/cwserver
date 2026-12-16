# cwserver HTTP benchmark

This benchmark compares cwserver with [Fastify](https://fastify.dev) and plain `node:http`, using plain-text and JSON responses at 10, 100, 500 and 1,000 concurrent connections.

Every number here was measured. The raw output of all 72 runs is in [results.json](results.json).

## Summary

- **Throughput:** cwserver served 62,000–79,000 requests per second from one process. That is 88–90% of plain `node:http`, and 5–9% behind Fastify.
- **Average latency:** cwserver stayed close to the others, at 0.14 ms with 10 connections and about 15 ms with 1,000.
- **P99 latency:** cwserver was within 0.04 ms of Fastify at 10 connections. From 100 connections up, it ranged from 4% lower to 16% higher than Fastify's.
- **CPU:** every server used one full core, so these are the limits of a single process.
- **Memory:** cwserver used 63–138 MB, against 76–113 MB for Fastify and 57–101 MB for `node:http`. It used less than Fastify up to 500 connections and more at 1,000.
- **Errors:** none on any server.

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
| 10 | node:http | 79,814 | 79,031–80,719 | 100% | 0.123 | 0.230 | 100% | 57 | 0 |
| 10 | Fastify | 77,804 | 77,356–78,484 | 97% | 0.127 | 0.260 | 100% | 76 | 0 |
| 10 | cwserver | 70,973 | 69,630–73,254 | 89% | 0.139 | 0.300 | 97% | 64 | 0 |
| 100 | node:http | 86,880 | 84,884–87,997 | 100% | 1.15 | 1.45 | 100% | 69 | 0 |
| 100 | Fastify | 84,774 | 84,681–85,126 | 98% | 1.18 | 1.45 | 100% | 78 | 0 |
| 100 | cwserver | 78,534 | 77,190–78,700 | 90% | 1.27 | 1.56 | 100% | 73 | 0 |
| 500 | node:http | 82,669 | 81,658–84,045 | 100% | 5.85 | 7.13 | 100% | 90 | 0 |
| 500 | Fastify | 80,390 | 77,683–81,222 | 97% | 5.94 | 7.28 | 100% | 101 | 0 |
| 500 | cwserver | 72,979 | 72,038–73,984 | 88% | 6.70 | 8.47 | 100% | 97 | 0 |
| 1,000 | node:http | 72,390 | 67,112–72,666 | 100% | 12.86 | 16.75 | 100% | 101 | 0 |
| 1,000 | Fastify | 68,261 | 66,174–69,710 | 94% | 13.61 | 18.60 | 100% | 109 | 0 |
| 1,000 | cwserver | 65,106 | 61,283–65,578 | 90% | 15.26 | 18.69 | 100% | 138 | 0 |

### JSON

| Connections | Server | Requests/s | Range | vs node:http | Avg latency (ms) | P99 latency (ms) | CPU | Memory (MB) | Errors |
|--:|---|--:|--:|--:|--:|--:|--:|--:|--:|
| 10 | node:http | 80,454 | 78,287–80,823 | 100% | 0.123 | 0.210 | 100% | 57 | 0 |
| 10 | Fastify | 77,484 | 76,205–77,699 | 96% | 0.128 | 0.260 | 100% | 76 | 0 |
| 10 | cwserver | 72,265 | 71,892–72,288 | 90% | 0.137 | 0.260 | 100% | 63 | 0 |
| 100 | node:http | 87,759 | 87,311–87,987 | 100% | 1.14 | 1.44 | 100% | 69 | 0 |
| 100 | Fastify | 82,877 | 81,805–84,416 | 94% | 1.21 | 1.49 | 100% | 79 | 0 |
| 100 | cwserver | 78,522 | 76,397–78,957 | 89% | 1.25 | 1.54 | 100% | 73 | 0 |
| 500 | node:http | 80,812 | 79,981–82,483 | 100% | 6.11 | 7.72 | 100% | 91 | 0 |
| 500 | Fastify | 76,390 | 72,382–77,606 | 95% | 6.54 | 7.84 | 100% | 102 | 0 |
| 500 | cwserver | 72,422 | 72,346–73,882 | 90% | 6.90 | 8.26 | 100% | 101 | 0 |
| 1,000 | node:http | 69,898 | 69,562–72,262 | 100% | 13.69 | 18.81 | 100% | 101 | 0 |
| 1,000 | Fastify | 66,432 | 65,896–68,363 | 95% | 13.61 | 22.98 | 100% | 113 | 0 |
| 1,000 | cwserver | 62,126 | 60,109–62,411 | 89% | 15.11 | 22.10 | 100% | 137 | 0 |

<!-- results:end -->

### Errors

No run had a connection error, a timeout or a response outside the 2xx range.

A run at 1,000 connections can still report `ECONNREFUSED` errors. autocannon opens all its connections at the same moment, and Windows may refuse some of them. Earlier runs showed this with both `node:http` and cwserver, so it doesn't point to a problem in one server.

### Compared with the previous run

The previous run measured commit `93ee5db` on the same day and the same PC. Since then, cwserver stopped storing a new `ctx.next` function on the context of every request. Those functions kept finished requests alive through several garbage collections, which caused longer pauses and made Node's memory area for new objects twice as large.

| Connections | Response | Requests/s before | Requests/s now | P99 before (ms) | P99 now (ms) | Memory before (MB) | Memory now (MB) |
|--:|---|--:|--:|--:|--:|--:|--:|
| 10 | Plain text | 75,200 | 70,973 | 0.20 | 0.30 | 133 | 64 |
| 10 | JSON | 72,160 | 72,265 | 0.23 | 0.26 | 137 | 63 |
| 100 | Plain text | 74,701 | 78,534 | 2.63 | 1.56 | 145 | 73 |
| 100 | JSON | 71,567 | 78,522 | 2.85 | 1.54 | 140 | 73 |
| 500 | Plain text | 68,832 | 72,979 | 14.76 | 8.47 | 155 | 97 |
| 500 | JSON | 68,690 | 72,422 | 15.82 | 8.26 | 165 | 101 |
| 1,000 | Plain text | 62,149 | 65,106 | 29.40 | 18.69 | 169 | 138 |
| 1,000 | JSON | 65,664 | 62,126 | 19.55 | 22.10 | 167 | 137 |

- **Better:** memory at every level. P99 and throughput at 100 and 500 connections, and for plain text at 1,000.
- **Not better:** plain text at 10 connections and JSON at 1,000 were about 5% slower than before, with a slightly higher P99. `node:http` was also about 4% slower in both cases, so most of the speed difference comes from the PC and not from cwserver.

The raw results of the previous run are in the git history of [results.json](results.json).

## Test setup

| | |
|---|---|
| Date | 16 December 2026 |
| CPU | Intel Core i7-13700 (16 cores, 24 threads) |
| Memory | 32 GB |
| Operating system | Windows 11 Pro 10.0.26300 |
| Node.js | 26.14.0 |
| cwserver | 4.1.4 |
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
