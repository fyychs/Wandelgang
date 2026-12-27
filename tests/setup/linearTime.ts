/**
 * Measures how the cost of a synchronous function grows with its input. Text from feed pages must cost linear time: the
 * server has one thread, and a pattern that rescans a long run holds it for seconds to minutes.
 */

/** Length of the long input that has to finish within a second. */
export const HOSTILE_PAGE_CHARS = 200_000;

/**
 * CPU time of this thread in milliseconds. Not the clock on the wall: the other test files run at the same time, and the
 * time they hold the core would otherwise look like time the function took.
 */
function cpuMilliseconds(): number {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
}

export function millisecondsFor(run: () => unknown): number {
  const start = cpuMilliseconds();
  run();
  return cpuMilliseconds() - start;
}

/** Time per call, from as many calls as fill 10 ms, so that timer noise does not decide about a fast function. */
function millisecondsPerCall(run: () => unknown): number {
  const start = cpuMilliseconds();
  let calls = 0;
  let elapsed = 0;
  while (elapsed < 10) {
    run();
    calls += 1;
    elapsed = cpuMilliseconds() - start;
  }
  return elapsed / calls;
}

function median(values: number[]): number {
  return values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
}

/** Median cost of the input with twice the repetitions over that of the shorter one: about 2 when linear, 4 when quadratic. */
export function doublingCost(make: (repeats: number) => string, run: (input: string) => unknown, repeats: number): number {
  const short = make(repeats);
  const long = make(2 * repeats);
  const shortTimes: number[] = [];
  const longTimes: number[] = [];
  // The first calls compile the patterns and are not counted
  run(short);
  run(long);
  // The two inputs take turns, so that a busy moment of the machine reaches both
  for (let round = 0; round < 5; round += 1) {
    shortTimes.push(millisecondsPerCall(() => run(short)));
    longTimes.push(millisecondsPerCall(() => run(long)));
  }
  return median(longTimes) / median(shortTimes);
}
