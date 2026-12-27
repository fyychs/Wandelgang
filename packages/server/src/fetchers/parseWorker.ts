/**
 * The page thread: reads the one page it was started with, answers with the plain result and ends. What a parser throws
 * reaches the server as the thread's error. Built beside the server as parseWorker.cjs (ADR 0008).
 */
import { parentPort, workerData } from 'node:worker_threads';
import { readPageOfKind, type PageTask } from './pageReaders.ts';

parentPort?.postMessage(readPageOfKind(workerData as PageTask));
