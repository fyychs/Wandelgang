/**
 * Reading a feed page runs on a thread of its own (parseWorker.ts), so the server answers while a page is parsed. A page
 * that takes longer than the time limit, or more memory than the heap limit, is given up together with its thread, and
 * its source keeps the stored data (ADR 0008).
 */
import { Worker } from 'node:worker_threads';
import type { SyncSourceName } from '@wandelgang/shared';
import { PAGE_TOO_HEAVY, PAGE_TOO_SLOW } from './answerChecks.ts';
import type { PageInput, PageKind, PageOutput, PageTask } from './pageReaders.ts';

/** A page that takes longer than this to read is logged, well before it reaches the time limit. */
export const SLOW_PAGE_MS = 2000;

/**
 * The longest one page may take, its thread's start of about 50 ms included. node-html-parser 9.0.20 costs quadratic time
 * on unclosed <div> tags: 10,000 take 0.9 s, and 29,900, which are within the size limits, 3 to 12 s, by machine and by
 * what stands between them. The closed or flat pages tried at the size limits are read in under 0.3 s.
 */
export const PAGE_TIME_LIMIT_MS = 10_000;

/**
 * The old generation a page thread may fill. The page shapes tried within the size limits (answerChecks.ts) were read under
 * 48 MB, and a sports answer of 5 MiB, the most that is downloaded, under 32 MB. A thread at this limit adds about 100 MB
 * to the process, which fits the container's 256 MB beside the server's 60 to 120 MB.
 */
export const PAGE_HEAP_LIMIT_MB = 64;

/** The limits of a page thread; tests lower them. */
export const pageLimits = { timeMs: PAGE_TIME_LIMIT_MS, heapMb: PAGE_HEAP_LIMIT_MB };

const YOUNG_GENERATION_MB = 16;
// About the stack of the server's own thread, not the 4 MB a thread gets by default: a page nested thousands deep fails
// as a page that cannot be read, on either thread
const STACK_MB = 1;

// The thread's file lies beside this one: parseWorker.ts in the sources, parseWorker.cjs beside the bundled server, where
// build:server defines import.meta.url
const THREAD_FILE = new URL(import.meta.url.endsWith('.cjs') ? './parseWorker.cjs' : './parseWorker.ts', import.meta.url);

/** What was read from a page, or why it was given up, as the run's status says it. */
export type PageRead<T> = { ok: true; value: T } | { ok: false; error: string };

function onPageThread<T>(source: SyncSourceName, task: PageTask): Promise<PageRead<T>> {
  const { timeMs, heapMb } = pageLimits;
  const givenUp = (error: string, why: string): PageRead<T> => {
    console.error(`Sync of ${source}: reading a page ${why} and was given up; its data stays as stored`);
    return { ok: false, error };
  };
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const thread = new Worker(THREAD_FILE, {
      workerData: task,
      resourceLimits: { maxOldGenerationSizeMb: heapMb, maxYoungGenerationSizeMb: YOUNG_GENERATION_MB, stackSizeMb: STACK_MB },
    });
    // The first of answer, error and time limit decides; it takes effect once the thread is gone and its memory with it
    let outcome: (() => void) | undefined;
    const end = (first: () => void) => {
      outcome ??= first;
      void thread.terminate();
    };
    const timer = setTimeout(() => end(() => resolve(givenUp(PAGE_TOO_SLOW, `took more than ${timeMs} ms`))), timeMs);
    thread.once('message', (value: T) => {
      const took = performance.now() - started;
      if (took > SLOW_PAGE_MS) console.warn(`Sync of ${source}: one page took ${Math.round(took)} ms to read`);
      end(() => resolve({ ok: true, value }));
    });
    // `on`, because an error without a listener would end the server
    thread.on('error', (err: NodeJS.ErrnoException) => {
      end(() => {
        if (err.code === 'ERR_WORKER_OUT_OF_MEMORY') resolve(givenUp(PAGE_TOO_HEAVY, `needed more than ${heapMb} MB`));
        else reject(err);
      });
    });
    thread.once('exit', (code) => {
      clearTimeout(timer);
      if (outcome) outcome();
      else reject(new Error(`The page thread ended with code ${code} before it answered`));
    });
  });
}

// One page thread at a time, over all sources: the mensa run alone brings 31 pages at once, and each thread has a heap of
// its own. A thread per page, started when its turn comes, leaves nothing held between runs and nothing to restart after
// a page was given up; a refresh reads fewer than 40 pages
let lastRead: Promise<unknown> = Promise.resolve();

/** Reads one page on a thread of its own, once the pages before it are read. What its parser throws is thrown on. */
export function readPage<K extends PageKind>(kind: K, page: PageInput<K>): Promise<PageRead<PageOutput<K>>> {
  const source: SyncSourceName = kind === 'tuHome' ? 'cinema' : kind;
  const read = lastRead.then(() => onPageThread<PageOutput<K>>(source, { kind, page }));
  lastRead = read.catch(() => undefined);
  return read;
}
