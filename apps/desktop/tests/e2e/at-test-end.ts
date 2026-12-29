// Ends what a test opened together with the test, also when a step failed before the test's own
// `finally` could begin, or when the test ran past its time.
import { getTestContext } from "node:test";

type End = () => Promise<void> | void;

/** What is still to end with a test, and whether all of it has, as Bun does not tell a test is over. */
interface Ends {
  readonly left: End[];
  over: boolean;
}

const endsOf = new WeakMap<object, Ends>();

/**
 * Runs each of `ends`, the last one first, and one that comes meanwhile too, as what opened later may still use what opened before it.
 * One that fails stops none of the others, and then every error is told.
 */
async function runsAll(ends: Ends): Promise<void> {
  const errors: unknown[] = [];
  for (let end = ends.left.pop(); end !== undefined; end = ends.left.pop()) {
    try {
      await end();
    } catch (error) {
      errors.push(error);
    }
  }
  ends.over = true;
  if (errors.length > 1) throw new AggregateError(errors, errors.map(String).join("\n"));
  if (errors.length === 1) throw errors[0];
}

/**
 * Runs `end` once the test at work is over, or the file when a hook before all its tests calls it. A
 * failure of `end` fails a test that passed. It throws once the test is over, so a step that a test
 * past its time left behind calls it before it opens anything.
 */
export function atTestEnd(end: End): void {
  const at = getTestContext();
  const known = at === undefined ? undefined : endsOf.get(at);
  if (at === undefined || !("after" in at) || at.signal.aborted || known?.over)
    throw new Error("No test is at work");
  if (known !== undefined) return void known.left.push(end);
  const ends = { left: [end], over: false };
  endsOf.set(at, ends);
  // Node leaves out every later hook of a test once one of them fails, so they all share one.
  at.after(() => runsAll(ends));
}
