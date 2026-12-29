// How many of some objects the program still holds, once what nothing leads to is collected.
import { Session } from "node:inspector";
import { setImmediate } from "node:timers/promises";

/** Collects what nothing leads to. The tests run on Bun and on Electron's Node. */
async function collect(): Promise<void> {
  if (process.versions.bun !== undefined) return Bun.gc(true);
  const session = new Session();
  session.connect();
  try {
    await new Promise<void>((resolve, reject) => {
      session.post("HeapProfiler.collectGarbage", (error) => (error ? reject(error) : resolve()));
    });
  } finally {
    session.disconnect();
  }
}

/** Objects a test makes, of which it can count those something still leads to. */
export function counted() {
  const made: WeakRef<object>[] = [];
  const held = () => made.filter((one) => one.deref() !== undefined).length;
  return {
    add: (one: object) => void made.push(new WeakRef(one)),
    made: () => made.length,
    /** How many are held once no more than `most` are, or after collecting for the last time. */
    held: async (most: number): Promise<number> => {
      for (let round = 0; round < 50; round += 1) {
        // What the last step awaited or looked at is held until its turn is over.
        // oxlint-disable-next-line eslint/no-await-in-loop -- one collection after another
        await setImmediate();
        // oxlint-disable-next-line eslint/no-await-in-loop -- one collection after another
        await collect();
        // oxlint-disable-next-line eslint/no-await-in-loop -- one collection after another
        await setImmediate();
        if (held() <= most) break;
      }
      return held();
    },
  };
}
