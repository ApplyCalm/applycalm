// The fill each application's pane offers to take while the app cannot tell who drives its page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { lastFills } from "../../../src/renderer/workspace/last-fills.ts";

void test("each application keeps its own fill while the person looks at another one", () => {
  const last = lastFills();
  const [first, second] = [
    { application: "1", turnId: 7 },
    { application: "2", turnId: 8 },
  ];
  last.keep("1", first);
  last.keep("2", second);
  assert.deepEqual([last.of("1"), last.of("2"), last.of(undefined)], [first, second, undefined]);
  // Its page shows none any more, and the other one's is still at work.
  last.keep("2", undefined);
  assert.deepEqual([last.of("1"), last.of("2")], [first, undefined]);
});

void test("only one that had a fill or changed since is asked for", () => {
  const last = lastFills();
  last.keep("1", { application: "1", turnId: 7 });
  last.heard("2");
  last.heard("3");
  assert.deepEqual(
    ["1", "2", "3", "4"].map((application) => last.mayFill(application)),
    [true, true, true, false],
  );
});
