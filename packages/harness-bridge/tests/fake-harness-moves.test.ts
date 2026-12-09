import assert from "node:assert/strict";
import { test } from "node:test";
import { withRefs } from "../src/fake-harness.ts";

/** The agent's move to the link `ref` names. */
const moveTo = (ref: unknown) => ({
  name: "ac_browser_navigate",
  arguments: { target: { kind: "snapshot-link", ref } },
});

void test("a fake move names its link by role and name, and takes the ref the turn's latest read gave it", () => {
  const tree = ['- link "Job #12: Support Engineer" [ref=e4]', '- link "Openings" [ref=f1e2]'].join(
    "\n",
  );
  assert.deepEqual(
    withRefs(moveTo({ refOf: { role: "link", name: "Openings" } }), tree),
    moveTo("f1e2"),
  );
  // A ref written out, and a move to the job link, go as they are.
  assert.deepEqual(withRefs(moveTo("e4"), tree), moveTo("e4"));
  const toJob = { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } };
  assert.deepEqual(withRefs(toJob, tree), toJob);
  const missing = moveTo({ refOf: { role: "link", name: "Apply" } });
  assert.throws(() => withRefs(missing, tree), /no link "Apply"/);
});
