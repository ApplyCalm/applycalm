// What a page may send after the agent pressed a button of it (ARCHITECTURE §4.4, layer 3). The
// requests of a real tab are tested in apps/desktop/tests/e2e/steps.e2e.ts.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  agentPressed,
  answerOver,
  letGoEnds,
  letGoJust,
  listOpens,
  MOST_MS,
  noteSocket,
  pageGone,
  personActs,
  personLetsGo,
  pressCarried,
  type PressedForm,
  pressedFor,
  pressedPages,
  pressOn,
  pressSettled,
  QUIET_MS,
  requestOver,
  type Sent,
  talksBySocket,
  waitsStill,
  weighNobodys,
  weighSent,
} from "../src/agent-press.ts";
import { refuseWorkers, workerStopped } from "../src/posts.ts";

const SITE = "https://orchard-lane.example";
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
const talksTo = (url: string) => {
  const page = {};
  noteSocket(page, url);
  return talksBySocket(page);
};
const OTHER = `${SITE}/api/other`;
const HOUR = 60 * 60_000;
/** A page the agent pressed a step's button of at 0. */
const pressed = (kind?: Parameters<typeof agentPressed>[2]) => {
  const page = {};
  agentPressed(page, 0, kind);
  return page;
};
/** What happens when the page of a button of `form` goes to `path` after the press. */
const goesTo = (path: string, form: PressedForm | null) =>
  weighSent(pressed({ form }), sent({ method: "GET", url: SITE + path, type: "mainFrame" }), 10);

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
  const page = pressed({ form: { names: ["name", "phone"] } });
  const goes = (url: string, type = "mainFrame") =>
    weighSent(page, sent({ method: "GET", url, type }), 10);
  // A page that moves on by an address of its own, as a script's "step=2", sends no field.
  assert.equal(goes(`${SITE}/apply?job=12`), "pass");
  assert.equal(goes(`${SITE}/apply`), "pass");
  assert.equal(goes(`${SITE}/apply?name=Mira`, "xhr"), "pass");
  assert.equal(goes(`${SITE}/apply?name=Mira`), "hold");
  // The page can change where its form goes once the press reaches it.
  assert.equal(goes("https://elsewhere.example/collect?job=12&phone=1", "subFrame"), "hold");
  assert.equal(weighSent(pressed(), sent({ method: "GET", type: "mainFrame" }), 10), "pass");
});

void test("a form that goes where it said is held, also with a field added as it left", () => {
  const form = { names: [], to: `${SITE}/apply?job=12` };
  assert.equal(goesTo("/apply?data=Mira", form), "hold");
  assert.equal(goesTo("/apply", form), "pass");
  assert.equal(goesTo("/questions?step=2", form), "pass");
  // A page that keeps its fields from being read may send any of them.
  assert.equal(goesTo("/questions?step=2", null), "hold");
  assert.equal(goesTo("/questions", null), "pass");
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

void test("after a pick in a list, the page saves where it saved before and sends nowhere else", () => {
  const page = {};
  weighSent(page, sent(), 0);
  agentPressed(page, 100, { answers: true, picks: true });
  assert.equal(weighSent(page, sent(), 110), "pass");
  assert.equal(weighSent(page, sent({ url: OTHER }), 120), "hold");
});

void test("an address first used while the agent opens a list is none the page saves to", () => {
  const page = {};
  const pick = { answers: true, picks: true };
  weighSent(page, sent(), 0);
  listOpens(page);
  // The save of the field before comes late, and the list asks for its options.
  assert.equal(weighSent(page, sent(), 10), "pass");
  assert.equal(weighSent(page, sent({ url: OTHER }), 20), "pass");
  agentPressed(page, 100, pick);
  assert.equal(weighSent(page, sent(), 110), "pass");
  assert.equal(weighSent(page, sent({ url: OTHER }), 120), "hold");
  // Once the agent goes on to another field, what the page sends by itself is a save again.
  const next = {};
  listOpens(next);
  answerOver(next, 100);
  weighSent(next, sent(), 200);
  agentPressed(next, 300, pick);
  assert.equal(weighSent(next, sent(), 310), "pass");
});

void test("a pick's next step still counts what the step before it asked", () => {
  const page = {};
  const pick = { answers: true, picks: true };
  agentPressed(page, 0, pick);
  assert.equal(weighSent(page, sent({ id: 7, method: "GET" }), 10), "pass");
  agentPressed(page, 100, pick);
  // The site answers late, and the page sends what follows from the answer.
  requestOver(7, QUIET_MS + 1000);
  assert.equal(weighSent(page, sent(), QUIET_MS + 1010), "hold");
});

void test("an address counts as a save only when the page used it without the person's press", () => {
  const page = {};
  weighSent(page, { ...sent(), pressed: true }, 0);
  agentPressed(page, 100, { answers: true });
  assert.equal(weighSent(page, sent(), 110), "hold");
});

void test("a send no page owns is stopped while a press counts, and is a try of the pressed page", () => {
  const page = pressed();
  assert.equal(weighNobodys(sent({ type: "ping" }), 10), "drop");
  assert.equal(pressOn(page, MOST_MS + 1), false);
  const tries = pressed();
  assert.equal(weighNobodys(sent({ method: "GET" }), 10), "pass");
  assert.equal(weighNobodys(sent(), 10), "hold");
  assert.deepEqual(pressedPages(10), [tries]);
  // Its worker tries again once the hold would have ended, and so does the page itself.
  assert.equal(weighNobodys(sent(), 60 * 60_000), "hold");
  assert.equal(weighSent(tries, sent(), 60 * 60_000), "hold");
  personActs(tries);
  assert.deepEqual(pressedPages(60 * 60_000), []);
  assert.equal(weighNobodys(sent(), 60 * 60_000), "pass");
});

void test("what a page's worker asks for keeps the page's hold, as what the page asks for does", () => {
  const page = pressed();
  const asks = sent({ method: "GET" });
  assert.equal(weighNobodys(asks, 100), "pass");
  requestOver(asks.id, QUIET_MS + 3000);
  assert.equal(weighSent(page, sent(), 2 * QUIET_MS + 3000), "hold");
  personActs(page);
});

void test("a worker's send is stopped for a press in one page while another page's press is over", () => {
  const first = pressed();
  const second = pressed();
  personActs(second);
  assert.equal(weighNobodys(sent(), 10), "hold");
  personActs(first);
});

void test("the agent's next press lets nothing go that the page was stopped from sending", () => {
  const page = pressed();
  weighSent(page, sent(), 10);
  agentPressed(page, 1000);
  // The page still gets its time to show what this press did, and holds up no later act.
  assert.equal(pressSettled(page, 1010, 500), false);
  assert.equal(pressSettled(page, 1500, 500), true);
  assert.equal(pressSettled(page, 1010), true);
  assert.equal(weighSent(page, sent(), 60 * 60_000), "hold");
  personActs(page);
});

void test("a try another page made stays that page's, and holds up no press in this one", () => {
  const opened = {};
  agentPressed(opened, 0);
  weighSent(opened, sent(), 10);
  const page = {};
  agentPressed(page, 1000, { form: { names: ["name"] } }, [opened]);
  assert.equal(pressSettled(page, 1010, 500), false);
  // The form this press sends into the other page is held there too.
  const form = { method: "GET", url: `${SITE}/apply?name=Mira`, type: "mainFrame" };
  assert.equal(weighSent(opened, sent(form), 1010), "hold");
  assert.equal(pressOn(page, 1000 + QUIET_MS + 1), false);
  assert.equal(weighSent(opened, sent(), 60 * 60_000), "hold");
  personActs(opened);
});

void test("a page the pressed one can reach is held too, also where it saved by itself before", () => {
  const opener = {};
  const beats = `${SITE}/api/beat`;
  weighSent(opener, sent({ url: beats }), 0);
  const page = {};
  agentPressed(page, 100, {}, [opener]);
  // The press may send the opener's whole form to the address that saved each answer.
  assert.equal(weighSent(opener, sent({ url: beats }), 110), "hold");
  assert.equal(weighSent(page, sent({ url: beats }), 130), "hold");
  personActs(opener);
  assert.equal(weighSent(opener, sent(), 140), "pass");
  assert.equal(weighSent(page, sent(), 60 * 60_000), "hold");
  personActs(page);
});

void test("a page may save where another page of the press was stopped from sending", () => {
  const page = {};
  weighSent(page, sent(), 0);
  agentPressed(page, 100);
  const opened = {};
  pressCarried(page, opened);
  assert.equal(weighSent(opened, sent(), 110), "hold");
  personActs(page);
  agentPressed(page, 200, { answers: true });
  assert.equal(weighSent(page, sent(), 210), "pass");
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

void test("an address the page saved to is one no more once the page was stopped there", () => {
  const page = {};
  weighSent(page, sent(), 0);
  agentPressed(page, 100);
  assert.equal(weighSent(page, sent(), 110), "hold");
  personActs(page);
  agentPressed(page, 200, { answers: true });
  assert.equal(weighSent(page, sent(), 210), "hold");
});

void test("what a page sends once the person let its request go is no save of its own", () => {
  const page = {};
  personLetsGo(page, 0);
  assert.equal(weighSent(page, sent(), QUIET_MS), "pass");
  agentPressed(page, QUIET_MS + 100, { answers: true });
  assert.equal(weighSent(page, sent(), QUIET_MS + 110), "hold");
});

void test("a worker's send waits as long as any page's try does, not only the pressed page's", () => {
  const opened = pressed();
  weighSent(opened, sent(), 10);
  const page = {};
  agentPressed(page, 1000, {}, [opened]);
  // This press is over, and the person has not answered what the other page tried.
  assert.equal(pressOn(page, 60 * 60_000), false);
  assert.equal(weighNobodys(sent(), 60 * 60_000), "hold");
  personActs(opened);
  assert.equal(weighNobodys(sent(), 60 * 60_000), "pass");
});

void test("a page that closes after the press ends no hold of its worker's", () => {
  const closes = pressed();
  pageGone(closes);
  assert.equal(weighNobodys(sent({ method: "GET" }), 10), "pass");
  // The person acts in another tab while the press still counts.
  personActs({});
  assert.equal(weighNobodys(sent(), 20), "hold");
  assert.equal(weighNobodys(sent(), 60 * 60_000), "hold");
  // No one can act in a page that is gone, so their next press in any tab answers its try.
  personActs({});
  assert.equal(weighNobodys(sent(), 60 * 60_000), "pass");
});

void test("a page that closes and whose worker tries nothing holds nothing for long", () => {
  pageGone(pressed());
  assert.equal(weighNobodys(sent(), QUIET_MS + 1), "pass");
});

void test("a page that closed is forgotten once its press is over and the agent presses again", () => {
  const closed = pressed();
  pageGone(closed);
  agentPressed({}, HOUR);
  assert.equal(pressedFor(closed), undefined);
});

void test("the person's press in one page keeps what another page of the agent's press tried", () => {
  const [page, other] = [{}, {}];
  agentPressed(page, 0, {}, [other]);
  for (const each of [page, other]) weighSent(each, sent(), 10);
  personActs(page);
  assert.equal(weighNobodys(sent({ url: OTHER }), HOUR), "hold");
});

void test("the person's press in the pressed page frees the tabs it reached that tried nothing", () => {
  const [still, tries] = [{}, {}];
  const page = {};
  agentPressed(page, 0, {}, [still, tries]);
  weighSent(page, sent(), 10);
  weighSent(tries, sent(), 10);
  personActs(page);
  assert.equal(weighSent(still, sent(), QUIET_MS), "hold");
  personActs(still);
  agentPressed(page, HOUR, {}, [still]);
  weighNobodys(sent({ url: OTHER }), HOUR + 10);
  personActs(page);
  // Its own press is no longer in doubt once it is over, and its site's worker sends again.
  assert.equal(weighSent(still, sent(), HOUR + QUIET_MS + 20), "pass");
  assert.equal(weighSent(tries, sent({ url: OTHER }), HOUR + QUIET_MS + 20), "hold");
  personActs(tries);
  assert.equal(weighNobodys(sent({ url: OTHER }), HOUR + QUIET_MS + 20), "pass");
});

void test("what goes on where the person just let the page send is theirs, while another waits", () => {
  const page = pressed();
  weighSent(page, sent(), 10);
  personLetsGo(page, 20);
  waitsStill(page, 20, `${SITE}/api/step`);
  assert.equal(letGoJust(page, 30), true);
  assert.equal(weighSent(page, sent({ url: OTHER }), 20 + QUIET_MS), "pass");
  assert.equal(weighSent(page, sent({ url: "https://second.example/apply" }), 30), "hold");
  assert.equal(weighSent(page, sent({ url: OTHER }), 21 + QUIET_MS), "hold");
  agentPressed({}, 40);
  assert.equal(letGoJust(page, 50), false);
  personActs(page);
});

void test("a page with a request that still waits for the person sends nothing more by itself", () => {
  const page = pressed();
  weighSent(page, sent(), 10);
  personLetsGo(page, 20);
  waitsStill(page, 20);
  assert.equal(weighSent(page, sent({ url: "https://second.example/apply" }), HOUR), "hold");
  personActs(page);
  assert.equal(weighSent(page, sent(), HOUR), "pass");
});

void test("a worker's send counts for the pages that may use the worker, and stops for no other", () => {
  const page = pressed();
  assert.equal(
    weighNobodys(sent(), 10, (each) => each !== page),
    "pass",
  );
  assert.equal(pressOn(page, QUIET_MS + 1), false);
  const uses = pressed();
  assert.equal(
    weighNobodys(sent(), 10, (each) => each === uses),
    "hold",
  );
});

void test("a page with a socket open to any site but a help desk's or a counter's talks by it", () => {
  for (const url of ["wss://orchard-lane.example/live", "wss://forms.hosted.example/socket"])
    assert.equal(talksTo(url), true, url);
  for (const url of [
    "wss://nexus-websocket-a.intercom.io/pubsub",
    "wss://client.relay.crisp.chat/w/b1/",
    "wss://ws.hotjar.com/api/v2/client/ws",
  ])
    assert.equal(talksTo(url), false, url);
  assert.equal(talksTo("wss://intercom.io.orchard-lane.example/live"), true);
});

void test("a worker's send stopped for a tab the press reached is a try of the pressed page too", () => {
  const [page, opened] = [{}, {}];
  agentPressed(page, 0, { answers: true }, [opened]);
  assert.equal(
    weighNobodys(sent(), 10, (each) => each === opened),
    "hold",
  );
  refuseWorkers(opened);
  // The agent acts on the page it pressed next, and that act tells of it.
  answerOver(page, 10);
  assert.equal(workerStopped(page), true);
  for (const each of [page, opened]) personActs(each);
});

void test("a crash ends what the person let the page send, and what still waits holds the rest", () => {
  const page = {};
  personLetsGo(page, 20);
  waitsStill(page, 20, `${SITE}/api/step`);
  letGoEnds(page);
  assert.equal(letGoJust(page, 30), false);
  assert.equal(weighSent(page, sent(), 30), "hold");
});
