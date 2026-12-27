# 0008 — Feed pages are parsed on a thread of their own

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

Feed pages were parsed on the server's one thread. A page within the size limits (1 MiB, 30,000 tags) could hold it for 12 s: node-html-parser 9.0.20 costs quadratic time on unclosed `<div>` tags. During that time the server answered nobody. Another parser would be a new dependency and a rewrite of every parser, and tighter size limits would come too close to the size of real pages.

## Decision

- Each page is read on a worker thread (`fetchers/parseWorker.ts`): the parser and the check of the page's frame (`fetchers/pageReaders.ts`), with plain data in and out. The server's thread keeps the fetching, the database and the translation.
- **A thread per page, one page at a time** over all sources (`fetchers/pageTime.ts`). Memory stays bounded by one thread however many pages a run brings, nothing is held between runs, and a page that was given up leaves nothing to restart. A thread from the bundle starts in about 50 ms, and a refresh reads fewer than 40 pages every six hours.
- A page gets **10 s** and a heap of **64 MB** (plus 16 MB young generation), with about the stack of the server's own thread. Over either limit the thread ends, the run records `Page took too long to read` or `Page needs too much memory`, and the source keeps its stored data, as with a page over the size limits.
- The build writes a second bundle, `dist-server/parseWorker.cjs`, which the image copies beside `server.cjs`. `build:server` defines `import.meta.url` in both, so the server finds the thread's file in the bundle as it does in the TypeScript sources.

## Consequences

- The server answers while a page is parsed. A refresh takes a little longer, as pages are read one after another and each starts a thread.
- A page that costs a thread all its time holds back the pages behind it for 10 s, those of other sources too.
- While a page is read the process can hold about 100 MB more than before.
- Tests that refresh start real threads and need real time: fake timers may not cover them.
