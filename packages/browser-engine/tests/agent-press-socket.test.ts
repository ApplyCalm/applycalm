// A socket a page opens for the agent's press, over which it could say anything unseen (ARCHITECTURE
// §4.4, layer 3). The sockets of a real tab are tested in apps/desktop/tests/e2e/steps.e2e.ts.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  agentPressed,
  noteSocket,
  personActs,
  pressedPages,
  type PressKind,
  QUIET_MS,
  type Sent,
  weighSent,
} from "../src/agent-press.ts";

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
  assert.equal(weighSent(theirs, { ...socket(), pressed: true }, 10), "pass");
});

void test("a page that had a socket open before the press may open another, as it could talk by that", () => {
  const page = {};
  noteSocket(page, SITE);
  assert.equal(weighSent(pressed({ answers: true }, page), socket(), 10), "pass");
});

void test("a held socket waits again until the person acts, and then opens", () => {
  const page = pressed();
  assert.equal(weighSent(page, socket(), 10), "hold");
  assert.equal(weighSent(page, socket(), HOUR), "hold");
  personActs(page);
  assert.equal(weighSent(page, socket(), HOUR), "pass");
});

void test("the page a held page goes on to may not open that socket by itself", () => {
  const [page, opened] = [{}, {}];
  agentPressed(page, 0, {}, [opened]);
  assert.equal(weighSent(opened, socket(), 10), "hold");
  // The person answers the pressed page alone, and the other was stopped there.
  personActs(page);
  assert.equal(weighSent(opened, socket(), HOUR), "hold");
});

void test("a socket a page opens as the agent types or gives a file is not weighed", () => {
  const answers = { names: ["name"], values: ["Mira Haddad"] };
  for (const kind of [{ file: answers }, { file: answers, typed: true }])
    assert.equal(weighSent(pressed(kind), socket(), 10), "pass", JSON.stringify(kind));
});
