// The page a person used in an application that left work, as by an archive, while Undo can bring
// the application back (ARCHITECTURE §4.5).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { closeOtherSources } from "@applycalm/browser-engine/child-tabs";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { closeLooked, UNDO_MS } from "../../src/main/undo-pages.ts";

// Made-up data only (AGENTS.md, rule 8).
const [FIRST, OPENED] = [8951, 8952];
const PAGE = "https://jobs.example/apply";
afterEach(() => {
  for (const id of [FIRST, OPENED]) tabOwners.forget(id);
});

/** Application 1 with the page of its site card open, `used` by the person or only looked at. */
function browser(used = true) {
  tabOwners.bindPrimary(FIRST, 1);
  tabOwners.bindSource(OPENED, 1);
  tabOwners.markAsked(OPENED, { application: 1, address: PAGE });
  if (used) tabOwners.personUsed(OPENED);
  const closed: number[] = [];
  const pages = [FIRST, OPENED].map((id) => ({ id, close: () => void closed.push(id) }));
  const tab = {
    page: { id: FIRST },
    closeOtherSources: (application?: number) => void closeOtherSources(pages, application),
  };
  let open: number | undefined = 1;
  const names = pages.map(({ id }) => ({ id, address: PAGE, title: "", visit: 1 }));
  const browserNow = {
    window: { isDestroyed: () => false },
    tabs: { all: () => [tab] },
    states: new Map([[tab, { tabs: names }]]),
    open: () => open,
  };
  /** The person goes to the page of `application`, or to one of none. */
  const goes = (application?: number) => {
    open = application;
    closeLooked(browserNow);
  };
  return { closed, goes };
}

void test("a page used in an archived application stays for a minute as the person goes elsewhere", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes } = browser();
  goes(undefined);
  assert.deepEqual(closed, [], "its application is at work");
  tabOwners.leaveOwner(1);
  goes(undefined);
  goes(2);
  t.mock.timers.tick(UNDO_MS - 1);
  assert.deepEqual(closed, [], "Undo can bring the application back");
  t.mock.timers.tick(1);
  assert.deepEqual(closed, [OPENED]);
});

void test("a page of an application that came back stays, and so does one the person looks at", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { closed, goes } = browser();
  tabOwners.leaveOwner(1);
  goes(undefined);
  tabOwners.returnOwner(1);
  t.mock.timers.tick(UNDO_MS);
  goes(2);
  assert.deepEqual(closed, []);
  tabOwners.leaveOwner(1);
  goes(1);
  t.mock.timers.tick(UNDO_MS);
  assert.deepEqual(closed, [], "the archived application is open");
  goes(undefined);
  t.mock.timers.tick(UNDO_MS);
  assert.deepEqual(closed, [OPENED]);
});

void test("a page they only looked at, or whose posting closed, goes at once", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const looked = browser(false);
  tabOwners.leaveOwner(1);
  looked.goes(undefined);
  assert.deepEqual(looked.closed, [OPENED]);
  const settled = browser();
  tabOwners.forgetOwner(1);
  settled.goes(undefined);
  assert.deepEqual(settled.closed, [OPENED]);
});
