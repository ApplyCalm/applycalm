// The timers of a watch, which a test holds and lets run out itself.
import assert from "node:assert/strict";

/** The timers a watch holds, which run out when the test says so. */
export function timers() {
  const held = new Map<number, { readonly run: () => Promise<void>; readonly ms: number }>();
  let made = 0;
  return {
    later: (run: () => Promise<void>, ms: number) => {
      made += 1;
      const mine = made;
      held.set(mine, { run, ms });
      return () => held.delete(mine);
    },
    waits: () => [...held.values()].map(({ ms }) => ms),
    ring: async () => {
      const [entry, ...others] = held.entries();
      assert.ok(entry !== undefined && others.length === 0, "one timer at a time");
      held.delete(entry[0]);
      await entry[1].run();
    },
  };
}
