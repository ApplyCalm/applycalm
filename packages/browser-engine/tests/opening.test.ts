// How the hold of the agent's press ends when a tab opens an address (ARCHITECTURE §4.4, layer 3).
// The openings of a real tab are tested in apps/desktop/tests/e2e/steps.e2e.ts.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  agentPressed,
  pageLeft,
  personActs,
  pressedPages,
  pressOn,
  pressTried,
  type Sent,
  weighNobodys,
  weighSent,
} from "../src/agent-press.ts";
import { loadsIn, openedNothing, personOpens } from "../src/opening.ts";

const SITE = "https://orchard-lane.example";
const NEXT_JOB = `${SITE}/apply?job=12`;
const OTHER = `${SITE}/api/other`;
const HOUR = 60 * 60_000;
// A worker's send counts for every press at once, so no test leaves one to the next.
beforeEach(() => {
  for (const page of pressedPages(0)) personActs(page);
});
let ids = 0;
const sent = (more: Partial<Sent> = {}): Sent => ({
  id: (ids += 1),
  method: "POST",
  url: `${SITE}/api/step`,
  type: "xhr",
  ...more,
});
/** An opening of an address in the tab itself. */
const opens = () => sent({ method: "GET", url: NEXT_JOB, type: "mainFrame" });
/** A page the agent pressed a step's button of at 0. */
const pressed = (kind?: Parameters<typeof agentPressed>[2]) => {
  const page = {};
  agentPressed(page, 0, kind);
  return page;
};

void test("an address the person gives the tab ends the hold, and one the agent opens keeps it", async () => {
  const page = pressed();
  weighSent(page, sent(), 10);
  await loadsIn(page, { url: NEXT_JOB, persons: false }, async () => pageLeft(page));
  assert.equal(weighSent(page, sent({ url: OTHER }), HOUR), "hold");
  await loadsIn(page, { url: NEXT_JOB, persons: true }, async () => {
    // The page still shown sends nothing more by itself while the next one is on its way.
    assert.equal(weighSent(page, sent({ url: OTHER }), HOUR), "hold");
    pageLeft(page);
  });
  assert.equal(weighSent(page, sent({ url: `${SITE}/api/read` }), HOUR), "pass");
  personActs(page);
});

void test("what a page was stopped from sending stays stopped in the tab until the person acts there", () => {
  const page = pressed();
  weighSent(page, sent(), 10);
  weighNobodys(sent({ url: OTHER }), 10);
  personOpens(page, NEXT_JOB);
  assert.equal(weighSent(page, opens(), 20), "pass");
  pageLeft(page);
  assert.equal(pressOn(page, 30), false);
  // A page can keep what it could not send and try again when it leaves, opens or by its worker.
  assert.equal(weighSent(page, sent(), HOUR), "hold");
  assert.equal(weighNobodys(sent({ url: OTHER }), HOUR), "hold");
  assert.equal(weighNobodys(sent({ url: `${SITE}/api/read` }), HOUR), "pass");
  // The worker of another site is no part of it.
  assert.equal(
    weighNobodys(sent({ url: OTHER }), HOUR, () => false),
    "pass",
  );
  personActs(page);
  assert.equal(weighSent(page, sent(), HOUR), "pass");
  assert.equal(weighNobodys(sent({ url: OTHER }), HOUR), "pass");
});

void test("a page that leaves by itself while the person's address opens keeps its hold", () => {
  const page = pressed({ form: { names: ["name"] } });
  weighSent(page, sent(), 10);
  personOpens(page, NEXT_JOB);
  const form = { method: "GET", url: `${SITE}/apply?name=Mira`, type: "mainFrame" };
  assert.equal(weighSent(page, sent(form), 20), "hold");
  pageLeft(page);
  assert.equal(weighSent(page, sent({ url: OTHER }), HOUR), "hold");
  // The person's own address passes, and so does what its site moves it to.
  personOpens(page, `${NEXT_JOB}#top`);
  const own = opens();
  assert.equal(weighSent(page, own, 30), "pass");
  assert.equal(weighSent(page, { ...own, url: `${SITE}/jobs?name=baker` }, 30), "pass");
  pageLeft(page);
  assert.equal(weighSent(page, sent({ url: `${SITE}/api/read` }), HOUR), "pass");
  personActs(page);
});

void test("a form the guard held counts as a try, and its address stays held after the page", () => {
  const page = pressed();
  pressTried(page, 10, `${SITE}/applications`);
  personOpens(page, NEXT_JOB);
  pageLeft(page);
  assert.equal(weighSent(page, sent({ url: `${SITE}/applications` }), HOUR), "hold");
  personActs(page);
});

void test("an opening that came to nothing ends no hold once the page moves on by itself", async () => {
  const page = pressed();
  weighSent(page, sent(), 10);
  personOpens(page, NEXT_JOB);
  openedNothing(page);
  pageLeft(page);
  assert.equal(weighSent(page, sent({ url: OTHER }), HOUR), "hold");
  // The agent's own opening ends with its call, whatever the tab tells meanwhile.
  await loadsIn(page, { url: NEXT_JOB, persons: true }, async () => {
    openedNothing(page);
    pageLeft(page);
  });
  assert.equal(pressOn(page, HOUR), false);
  personActs(page);
});

void test("a page that moves on by itself keeps its hold, also after a load that never came", async () => {
  const page = pressed();
  weighSent(page, sent(), 10);
  await loadsIn(page, { url: NEXT_JOB, persons: true }, async () => undefined);
  pageLeft(page);
  assert.equal(weighSent(page, sent(), 60 * 60_000), "hold");
});

void test("an address ApplyCalm opens is no form, though it names a field of the page before", async () => {
  const page = pressed({ form: { names: ["job"] } });
  await loadsIn(page, { url: NEXT_JOB, persons: false }, async () => {
    assert.equal(weighSent(page, opens(), 10), "pass");
    assert.equal(weighSent(page, { ...opens(), type: "subFrame" }, 10), "hold");
  });
  assert.equal(weighSent(page, opens(), 20), "hold");
});
