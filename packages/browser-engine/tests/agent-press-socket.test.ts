// A socket a page opens for the agent's press, over which it could say anything unseen (ARCHITECTURE
// §4.4, layer 3). The sockets of a real tab are tested in apps/desktop/tests/e2e/steps.e2e.ts.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  agentPressed,
  noteSocket,
  pageLeft,
  personActs,
  pressedPages,
  type PressKind,
  QUIET_MS,
  type Sent,
  waitsStill,
  weighSent,
} from "../src/agent-press.ts";
import { personOpens } from "../src/opening.ts";

const SITE = "wss://orchard-lane.example/live";
const HOUR = 60 * 60_000;
beforeEach(() => {
  for (const page of pressedPages(0)) personActs(page);
});
let ids = 0;
const socket = (url = SITE): Sent => ({ id: (ids += 1), method: "GET", url, type: "webSocket" });
const pressed = (kind: PressKind = {}, page = {}) => {
  agentPressed(page, 0, kind);
  return page;
};

void test("a socket a page opens for the agent's press waits, to its own site and to any other", () => {
  for (const kind of [{}, { form: null }, { answers: true }, { picks: true }])
    for (const url of [SITE, "wss://forms.hosted.example/socket", "ws://127.0.0.1:8080/live"])
      assert.equal(weighSent(pressed(kind), socket(url), 10), "hold", JSON.stringify([kind, url]));
});

void test("a help desk's socket and a counter's open all the same", () => {
  for (const url of ["wss://nexus-websocket-a.intercom.io/pubsub", "wss://ws.hotjar.com/api/v2"])
    assert.equal(weighSent(pressed(), socket(url), 10), "pass", url);
});

void test("a socket outside a hold opens, and so does one the person's press opens", () => {
  assert.equal(weighSent({}, socket(), 0), "pass");
  const page = pressed();
  assert.equal(weighSent(page, socket(), QUIET_MS + 1), "pass");
  const theirs = pressed();
  personActs(theirs);
  assert.equal(weighSent(theirs, socket(), 10), "pass");
});

void test("a page may open another socket to a site it has one open to, and to no other", () => {
  const page = {};
  noteSocket(page, SITE);
  pressed({ answers: true }, page);
  assert.equal(weighSent(page, socket(`${SITE}?again=1`), 10), "pass");
  assert.equal(weighSent(page, socket("wss://forms.hosted.example/socket"), 10), "hold");
});

void test("a held socket waits again until the person acts, and then opens", () => {
  const page = pressed();
  assert.equal(weighSent(page, socket(), 10), "hold");
  assert.equal(weighSent(page, socket(), HOUR), "hold");
  personActs(page);
  assert.equal(weighSent(page, socket(), HOUR), "pass");
});

void test("a tab the press reached stays held at a socket it was stopped from, though the person acts in the other", () => {
  const [page, opened] = [{}, {}];
  agentPressed(page, 0, {}, [opened]);
  assert.equal(weighSent(opened, socket(), 10), "hold");
  // The person answers the pressed page alone, and the other was stopped there.
  personActs(page);
  assert.equal(weighSent(opened, socket(), HOUR), "hold");
});

void test("a socket a page was stopped from waits on its next page, whatever that one opened since", () => {
  const page = pressed();
  assert.equal(weighSent(page, socket(), 10), "hold");
  personOpens(page, "https://orchard-lane.example/jobs/2");
  pageLeft(page);
  noteSocket(page, "wss://orchard-lane.example/news");
  assert.equal(weighSent(page, socket(), HOUR), "hold");
  assert.equal(weighSent(page, socket("wss://orchard-lane.example/other"), HOUR), "pass");
  personActs(page);
});

const ANSWERS = { names: ["name"], values: ["Mira Haddad"] };

void test("a socket a page opens as the agent types in a form it read, or gives it a file, opens", () => {
  for (const kind of [{ file: ANSWERS }, { file: ANSWERS, typed: true }])
    assert.equal(weighSent(pressed(kind), socket(), 10), "pass", JSON.stringify(kind));
});

void test("a socket waits where every send does, as nothing was read or a field is left", () => {
  for (const kind of [
    { file: null },
    { file: null, typed: true },
    { file: ANSWERS, leaves: "Mira" },
  ])
    assert.equal(weighSent(pressed(kind), socket(), 10), "hold", JSON.stringify(kind));
  // Only the page that got the file was read, and not another its scripts reach.
  const [page, other] = [{}, {}];
  agentPressed(page, 0, { file: ANSWERS }, [other]);
  assert.equal(weighSent(other, socket(), 10), "hold");
});

/** What happens to a socket to `to` once the person let the page send to `from`. */
const goesOn = (from: string, to: string) => {
  const page = {};
  waitsStill(page, 0, from);
  return weighSent(page, socket(to), 10);
};

void test("a socket goes on where the person just let the page send, by the rule of its site", () => {
  assert.equal(goesOn("https://orchard-lane.example/apply", SITE), "pass");
  assert.equal(
    goesOn("https://orchard-lane.example/apply", "wss://forms.hosted.example/live"),
    "hold",
  );
});
