// What a page may send after the agent pressed a button of it (ARCHITECTURE §4.4, layer 3). The
// requests of a real tab are tested in apps/desktop/tests/e2e/steps.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  agentPressed,
  MOST_MS,
  personActs,
  pressCarried,
  pressOn,
  pressRenewed,
  QUIET_MS,
  requestOver,
  type Sent,
  weighNobodys,
  weighSent,
} from "../src/agent-press.ts";

const SITE = "https://orchard-lane.example";
let ids = 0;
const sent = (more: Partial<Sent> = {}): Sent => ({
  id: (ids += 1),
  method: "POST",
  url: `${SITE}/api/step`,
  type: "xhr",
  ...more,
});
/** A page the agent pressed a step's button of at 0. */
const pressed = (kind?: Parameters<typeof agentPressed>[2]) => {
  const page = {};
  agentPressed(page, 0, kind);
  return page;
};

void test("a page the agent did not press sends as it likes", () => {
  assert.equal(weighSent({}, sent(), 0), "pass");
  assert.equal(weighSent({}, sent({ type: "ping" }), 0), "pass");
});

void test("what a page sends after the agent's press is held, and what it only reads passes", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "post"])
    assert.equal(weighSent(pressed(), sent({ method }), 10), "hold", method);
  for (const method of ["GET", "HEAD", "OPTIONS"])
    assert.equal(weighSent(pressed(), sent({ method }), 10), "pass", method);
});

void test("a hold lasts while the page is busy after the press, and then ends", () => {
  assert.equal(weighSent(pressed(), sent(), QUIET_MS), "hold");
  assert.equal(weighSent(pressed(), sent(), QUIET_MS + 1), "pass");
  const page = pressed();
  // A page that asks its site whether the step is right before it sends it.
  const asks = sent({ method: "GET" });
  assert.equal(weighSent(page, asks, 100), "pass");
  assert.equal(pressOn(page, QUIET_MS + 3000), true);
  requestOver(asks.id, QUIET_MS + 3000);
  assert.equal(weighSent(page, sent(), 2 * QUIET_MS + 3000), "hold");
});

void test("a page that never stops asking does not keep a hold for good", () => {
  const page = pressed();
  weighSent(page, sent({ method: "GET" }), 100);
  assert.equal(pressOn(page, MOST_MS), true);
  assert.equal(pressOn(page, MOST_MS + 1), false);
});

void test("once the page tried to send, each new try is held until the person acts", () => {
  const page = pressed();
  assert.equal(weighSent(page, sent(), 10), "hold");
  assert.equal(weighSent(page, sent(), 60 * 60_000), "hold");
  personActs(page);
  assert.equal(weighSent(page, sent(), 60 * 60_000), "pass");
});

void test("Hand back holds a page's next try for as long as after a press", () => {
  const page = pressed();
  weighSent(page, sent(), 10);
  pressRenewed(page, 100_000);
  assert.equal(pressOn(page, 100_000 + QUIET_MS), true);
  assert.equal(weighSent(page, sent(), 100_000 + QUIET_MS + 1), "pass");
  const untried = pressed();
  pressRenewed(untried, 100_000);
  assert.equal(pressOn(untried, 100_001), false);
});

void test("a page the press opened is held as the page that opened it", () => {
  const page = pressed();
  const opened = {};
  pressCarried(page, opened);
  assert.equal(weighSent(opened, sent(), 10), "hold");
  const other = {};
  pressCarried({}, other);
  assert.equal(weighSent(other, sent(), 10), "pass");
});

void test("a visit report goes nowhere and asks nothing of the person", () => {
  const page = pressed();
  for (const report of [
    { type: "ping" },
    { type: "cspReport" },
    { url: "https://region1.google-analytics.com/g/collect?v=2" },
    { url: "https://browser-intake-datadoghq.com/api/v2/rum" },
    { url: "https://o1.ingest.sentry.io/api/2/envelope/" },
  ])
    assert.equal(weighSent(page, sent(report), 10), "drop", JSON.stringify(report));
  assert.equal(pressOn(page, 10 + QUIET_MS + 1), false);
  // A name that only looks like one of theirs is no report.
  for (const url of ["https://notsentry.io/apply", "https://sentry.io.orchard-lane.example/apply"])
    assert.equal(weighSent(pressed(), sent({ url }), 10), "hold", url);
});

void test("a form that carries its fields in the address is held as one that posts them", () => {
  const page = pressed({ submitsTo: `${SITE}/apply?job=12#top` });
  const goes = (url: string, type = "mainFrame") =>
    weighSent(page, sent({ method: "GET", url, type }), 10);
  assert.equal(goes(`${SITE}/next?job=12`), "pass");
  assert.equal(goes(`${SITE}/apply`), "pass");
  assert.equal(goes(`${SITE}/apply?name=Mira`, "xhr"), "pass");
  assert.equal(goes(`${SITE}/apply?name=Mira`), "hold");
  assert.equal(weighSent(pressed(), sent({ method: "GET", type: "mainFrame" }), 10), "pass");
});

void test("a page that saves each answer goes on, and an answer that sends elsewhere is held", () => {
  const page = {};
  const save = `${SITE}/api?op=SetFormValue`;
  assert.equal(weighSent(page, sent({ url: save }), 0), "pass");
  agentPressed(page, 100, { answers: true });
  assert.equal(weighSent(page, sent({ url: save }), 110), "pass");
  assert.equal(weighSent(page, sent({ url: `${SITE}/api?op=Submit` }), 120), "hold");
  // A step's button may send the whole form to the address that saved each answer.
  const stepped = {};
  weighSent(stepped, sent({ url: save }), 0);
  agentPressed(stepped, 100);
  assert.equal(weighSent(stepped, sent({ url: save }), 110), "hold");
});

void test("an address counts as a save only when the page used it without the person's press", () => {
  const page = {};
  weighSent(page, { ...sent(), pressed: true }, 0);
  agentPressed(page, 100, { answers: true });
  assert.equal(weighSent(page, sent(), 110), "hold");
});

void test("a request no page owns is stopped only while a press counts", () => {
  const page = pressed();
  assert.equal(weighNobodys(sent(), 10), "drop");
  assert.equal(weighNobodys(sent({ method: "GET" }), 10), "pass");
  personActs(page);
  assert.equal(weighNobodys(sent(), 10), "pass");
});

void test("an address the page was stopped from sending to is never one it saves to by itself", () => {
  const page = pressed();
  assert.equal(weighSent(page, sent(), 10), "hold");
  // The person let it go, and the page then sends there again by itself.
  personActs(page);
  assert.equal(weighSent(page, sent(), 20), "pass");
  agentPressed(page, 100, { answers: true });
  assert.equal(weighSent(page, sent(), 110), "hold");
});
