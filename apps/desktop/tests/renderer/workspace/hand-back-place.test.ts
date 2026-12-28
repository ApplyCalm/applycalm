// Where the browser pane has its one Hand back (Next 890): under the words that name it, or in the
// toolbar, and never in neither.
import assert from "node:assert/strict";
import { test } from "node:test";
import { refillsAt } from "../../../src/renderer/workspace/hand-back-place.ts";

const EMPTY = {
  address: "",
  title: "",
  canGoBack: false,
  canGoForward: false,
  loading: false,
  tabs: [{ id: 1, address: "", title: "", visit: 0 }],
  shown: 0,
  look: "system" as const,
};
const PANE = {
  tabs: EMPTY,
  control: { handBack: "7" },
  trouble: false,
  refills: true,
  application: "7",
};

void test("the page area has the button while the agent's tab is empty or its page crashed", () => {
  assert.equal(refillsAt(PANE), "7");
  const page = { ...EMPTY, address: "https://orchard-lane.example/apply" };
  assert.equal(refillsAt({ ...PANE, tabs: page }), undefined);
  assert.equal(refillsAt({ ...PANE, tabs: { ...page, crashed: true } }), "7");
  assert.equal(refillsAt({ ...PANE, tabs: { ...EMPTY, shown: 1 } }), undefined);
  assert.equal(refillsAt({ ...PANE, refills: false }), undefined);
});

// The pane says then that the page did not open, whose words name no Hand back.
void test("a crashed page that did not open again leaves the button to the toolbar", () => {
  const page = { ...EMPTY, address: "https://orchard-lane.example/apply" };
  const failed = { ...page, crashed: true, failed: "ERR_FAILED" } as const;
  assert.equal(refillsAt({ ...PANE, tabs: failed }), undefined);
  assert.equal(refillsAt({ ...PANE, tabs: { ...failed, address: "" } }), undefined);
});

void test("while the page area says that a call failed, the button is the toolbar's", () => {
  assert.equal(refillsAt({ ...PANE, trouble: true }), undefined);
});
