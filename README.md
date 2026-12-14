# #81 Multi Thread Web Crawler — Advanced

A **simulation** of a multi-threaded web crawler. It performs **no real crawling and no
network requests**: the entire "web" is a generated graph of 240 pages held in memory.

## What it does
- Generates a deterministic local web graph (seeded RNG): 240 pages across 10 sections,
  ~1,100 links, cycles/back-links, slow pages (900ms+), and 301/404/500 responses.
- About 30% of pages live under `/private/`, `/admin/` or `/checkout/` and are
  robots-disallowed; a simulated `robots.txt` is shown in the UI.
- Runs a configurable **worker pool (1–16 workers)**, each worker's state
  (idle/busy, current URL, depth, latency, completed count, progress bar) is visible live.
- **BFS queue** with a visited set and a queued set, so duplicates are detected and counted.
- **Rate limiting**: a global cap on request starts per simulated second.
- **Depth limit** and **max-pages limit**, both enforced and counted when they skip work.
- Live stats (fetched, 200s, errors, redirects, robots-blocked, queue size, busy workers,
  pages/sim-second, duplicates skipped) and a canvas chart of pages/sec vs queue size.
- Results table with status codes (200/301/404/500/ROBOTS), filterable by status and URL text.
- Start / Pause / Resume / Reset. Settings and a last-run summary persist in `localStorage`.

## Architecture
- One self-contained `index.html`: inline CSS/JS, no CDN, fonts, images or APIs; works from `file://`.
- A simulated clock drives the engine: each fetch occupies a worker for the page's latency
  in simulated milliseconds, so concurrency, rate limiting and slow pages interact realistically
  without real waiting. `advance(ms)` steps the simulation; a timer calls it in real time.
- Dispatch loop: idle workers pull from the BFS queue subject to the rate-limit gate
  (`nextStartAt`) and the max-pages cap; completions enqueue newly discovered links
  (or a redirect target for 301s) after robots/depth/duplicate checks.

## How to run
Open `index.html` in any modern browser. Pick workers/depth/rate, press **Start crawl**.
Try 1 worker vs 16 workers, and toggling "Respect robots.txt" off, to see the difference.

## Tech
Vanilla HTML/CSS/JavaScript, Canvas 2D for the chart, `localStorage` for settings.

## Honest limits
- This is a model, not a crawler: no DNS, HTTP, HTML parsing, TLS, or real threading.
  "Workers" are simulated slots on one JS thread; timings are simulated, not measured.
- The graph is fixed (same seed every load) and small (240 pages) by design.
- Robots handling covers simple `Disallow` prefixes only — no wildcards, sitemaps or
  per-agent rules. Rate limiting is a single global gate, not per-host politeness.

Built by MITHAIGHAR TOUFIQ
