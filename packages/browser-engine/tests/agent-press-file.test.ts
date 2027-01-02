// What a page may send after the agent gave a field of it a file (ARCHITECTURE §4.4, layer 3). The
// requests of a real tab are tested in apps/desktop/tests/e2e/file-sends.e2e.ts.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  agentPressed,
  answerOver,
  fileHeld,
  MOST_MS,
  noteSaved,
  noteWorkerSaved,
  personActs,
  personLetsGo,
  pressedPages,
  pressSettled,
  requestOver,
  type Sent,
  stands,
  weighNobodys,
  weighSent,
} from "../src/agent-press.ts";
import type { FormAnswers } from "../src/pressed-form.ts";

const SITE = "https://orchard-lane.example";
const FORM = '{"who":"Mira Haddad"}';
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
const opening = (path: string, type = "mainFrame") =>
  sent({ method: "GET", url: SITE + path, type });

/** A page the agent gave a file at 0, whose form then held `file`. */
const gave = (file: FormAnswers | null, reached: readonly object[] = []) => {
  const page = {};
  const form = file === null ? null : { names: file.names };
  agentPressed(page, 0, { answers: true, form, file }, reached);
  return page;
};
const ANSWERS = { names: ["full_name", "email"], values: ["Mira Haddad"] };
const saying = (text: string, more: Partial<Sent> = {}) =>
  sent({ body: [{ bytes: Buffer.from(text) }], ...more });

void test("a page that has its file sends the file on, and its form waits for the person", () => {
  const page = gave(ANSWERS);
  assert.equal(weighSent(page, saying('{"file":"cv.pdf"}'), 10), "pass");
  assert.equal(weighSent(page, saying(FORM), 20), "hold");
  // Once it tried, everything it sends waits, as after any press.
  assert.equal(weighSent(page, saying('{"file":"cv.pdf"}'), 30), "hold");
});

void test("a form that could not be read holds all a page sends once it has its file", () => {
  assert.equal(weighSent(gave(null), saying("{}"), 10), "hold");
  assert.equal(weighSent(gave(null), opening("/apply?full_name=Mira+Haddad"), 10), "hold");
  assert.equal(weighSent(gave(null), opening("/apply"), 10), "pass");
  // The other tabs its scripts can reach were not read either.
  const other = {};
  gave(ANSWERS, [other]);
  assert.equal(weighSent(other, saying("{}"), 10), "hold");
});

void test("a form in an address waits too once its page has its file", () => {
  assert.equal(weighSent(gave(ANSWERS), opening("/apply?email=", "mainFrame"), 10), "hold");
  assert.equal(weighSent(gave(ANSWERS), opening("/apply?who=Mira+Haddad", "subFrame"), 10), "hold");
  assert.equal(weighSent(gave(ANSWERS), opening("/questions?step=2", "mainFrame"), 10), "pass");
  // What a script only asks for is not weighed after any press.
  assert.equal(weighSent(gave(ANSWERS), opening("/apply?who=Mira+Haddad", "xhr"), 10), "pass");
});

void test("the agent's next act waits for what an answer made its page ask, and then ends the hold", () => {
  const page = gave(ANSWERS);
  assert.equal(weighSent(page, saying("a file", { id: 90 }), 10), "pass");
  answerOver(page, 1000);
  assert.equal(pressSettled(page, 1000), false);
  requestOver(90, 7000);
  // The page hears the answer a moment later, and sends its form then.
  answerOver(page, 7010);
  assert.equal(weighSent(page, saying(FORM), 7020), "hold");
  const quiet = gave(ANSWERS);
  weighSent(quiet, saying("a file", { id: 91 }), 10);
  requestOver(91, 1000);
  answerOver(quiet, 1300);
  assert.equal(weighSent(quiet, saying(FORM), 1310), "pass");
});

void test("the key after a typed date still counts what the typing made its page ask", () => {
  const page = {};
  const typing = { answers: true, form: { names: ANSWERS.names }, file: ANSWERS, typed: true };
  agentPressed(page, 0, typing);
  assert.equal(weighSent(page, sent({ id: 92, method: "GET" }), 10), "pass");
  agentPressed(page, 3000, typing);
  // The agent goes on, and the site answers late.
  answerOver(page, 4000);
  assert.equal(pressSettled(page, 4000), false);
  requestOver(92, 6000);
  assert.equal(weighSent(page, saying(FORM), 6010), "hold");
});

void test("a hold that begins late counts what its page asked since the typing before it", () => {
  const page = {};
  // The form was not whole yet, so nothing was held as the page heard the date.
  assert.equal(weighSent(page, sent({ id: 93, method: "GET" }), 5), "pass");
  assert.equal(weighSent(page, sent({ id: 94, method: "GET" }), 110), "pass");
  assert.equal(weighSent(page, sent({ id: 95, method: "GET" }), 120), "pass");
  requestOver(95, 300);
  agentPressed(page, 500, { answers: true, form: null, file: ANSWERS, typed: true, since: 100 });
  // The agent goes on, and the site answers late.
  answerOver(page, 1500);
  assert.equal(pressSettled(page, 1500), false);
  requestOver(94, 3600);
  assert.equal(weighSent(page, saying(FORM), 3610), "hold");
  personActs(page);
  // What it asked before the typing keeps no hold.
  agentPressed(page, 4000, { answers: true, form: null, file: ANSWERS, typed: true, since: 100 });
  answerOver(page, 5000);
  assert.equal(weighSent(page, saying(FORM), 5010), "pass");
});

void test("a page that asks for nothing is held after its file until the agent acts or time is up", () => {
  const idle = gave(ANSWERS);
  answerOver(idle, 1000);
  assert.equal(weighSent(idle, saying(FORM), 1010), "pass");
  assert.equal(weighSent(gave(ANSWERS), saying(FORM), MOST_MS), "hold");
  assert.equal(weighSent(gave(ANSWERS), saying(FORM), MOST_MS + 1), "pass");
});

void test("a tab the page can reach is held after a file for as long as the page is", () => {
  for (const [at, fate] of [
    [MOST_MS, "hold"],
    [MOST_MS + 1, "pass"],
  ] as const) {
    const other = {};
    gave(ANSWERS, [other]);
    assert.equal(weighSent(other, saying("{}"), at), fate);
    personActs(other);
  }
});

void test("the person's own press or Send it ends the hold after a file", () => {
  for (const acts of [personActs, (page: object) => personLetsGo(page, 20)]) {
    const page = gave(ANSWERS);
    acts(page);
    assert.equal(weighSent(page, saying(FORM), 6000), "pass");
  }
});

void test("a visit report that names the person goes nowhere, and holds nothing of its page", () => {
  const page = gave(ANSWERS);
  const report = saying(FORM, { url: "https://api.segment.io/v1/track" });
  assert.equal(weighSent(page, report, 10), "drop");
  assert.equal(weighNobodys(report, 20), "drop");
  assert.equal(stands(page), false);
  assert.equal(weighSent(page, saying('{"file":"cv.pdf"}'), 30), "pass");
});

void test("a page whose worker saves each answer goes on, and one that sends elsewhere waits", () => {
  const page = {};
  const save = { url: `${SITE}/api/draft` };
  noteSaved(page, sent(save), 0);
  agentPressed(page, 100, { answers: true, form: { names: ANSWERS.names }, file: ANSWERS });
  assert.equal(weighNobodys(saying(FORM, save), 110), "pass");
  assert.equal(weighNobodys(saying(FORM), 120), "hold");
  personActs(page);
  // A step's button may send the whole form to the address that saved each answer.
  const stepped = {};
  noteSaved(stepped, sent(save), 0);
  agentPressed(stepped, 100);
  assert.equal(weighNobodys(sent(save), 110), "hold");
});

const TYPED = { answers: true, typed: true, form: { names: ANSWERS.names }, file: ANSWERS };

void test("an address that took the answer just typed takes no whole form of an answer typed", () => {
  const page = {};
  agentPressed(page, 0, TYPED);
  // The site hears of the one answer at the address that takes the application too.
  assert.equal(weighSent(page, saying('{"value":"Orchard Lane"}'), 10), "pass");
  assert.equal(weighSent(page, saying(FORM), 20), "hold");
  const later = {};
  agentPressed(later, 0, TYPED);
  assert.equal(weighSent(later, saying('{"value":"Orchard Lane"}'), 10), "pass");
  agentPressed(later, 1000, TYPED);
  assert.equal(weighSent(later, saying(FORM), 1010), "hold");
});

/** A page that kept an answer typed at its address, and in which the agent then answers. */
const kept = (more: Parameters<typeof agentPressed>[2], body = '{"value":"Orchard Lane"}') => {
  const page = {};
  agentPressed(page, 0, TYPED);
  assert.equal(weighSent(page, saying(body), 10), "pass");
  agentPressed(page, 1000, { answers: true, form: null, ...more });
  return page;
};

void test("an address that took an answer typed takes no other while the page's answers are unread", () => {
  for (const answered of [undefined, null])
    assert.equal(weighSent(kept({ answered }), saying('{"agree":true}'), 1010), "hold");
});

void test("an address that took an answer typed takes one answer at a time, as it took that one", () => {
  const answered = ANSWERS;
  const alike = '{"field":"town","value":"Orchard Lane"}';
  const pass = (body: string, first?: string) =>
    assert.equal(weighSent(kept({ answered }, first), saying(body), 1010), "pass", body);
  const hold = (body: string, first?: string) =>
    assert.equal(weighSent(kept({ answered }, first), saying(body), 1010), "hold", body);
  pass('{"field":"agree","value":true}', alike);
  // Several answers tell of a form by their number, whatever each of them says.
  hold('{"answers":["Al",true]}');
  hold('{"field":"agree","value":true,"more":1}', alike);
  hold('{"answers":[true,"EG"]}', alike);
  hold("words that are no form");
  // One field may hold several answers written together, in whichever case.
  hold('{"value":"MIRA HADDAD, Orchard Lane"}');
});

const long = (letter: string) => `{"value":"true","query":"${letter.repeat(41)}"}`;
const after = (first: string, then: Sent) =>
  weighSent(kept({ answered: ANSWERS }, first), then, 1010);

void test("an address that took an answer typed takes no file and no long words new to it", () => {
  assert.equal(after(long("a"), saying(long("a"))), "pass");
  assert.equal(after(long("a"), saying(long("b"))), "hold");
  // What a file holds comes with no words to read.
  const value = { bytes: Buffer.from('{"value":true}') };
  assert.equal(after('{"value":"Orchard Lane"}', sent({ body: [value, {}] })), "hold");
});

void test("an address that took an answer in words that can't be read takes no later one", () => {
  const page = {};
  agentPressed(page, 0, TYPED);
  // Its address holds a field, and its body is no form.
  const url = `${SITE}/api/step?id=1`;
  assert.equal(weighSent(page, saying("Al and more", { url }), 10), "pass");
  agentPressed(page, 1000, { answers: true, form: null, answered: ANSWERS });
  assert.equal(weighSent(page, saying("Al and more", { url }), 1010), "hold");
});

void test("an address one tab took an answer at takes none for an answer in another tab", () => {
  const other = kept({ answered: ANSWERS });
  agentPressed({}, 2000, { answers: true, form: null, answered: ANSWERS }, [other]);
  assert.equal(weighSent(other, saying('{"agree":true}'), 2010), "hold");
});

void test("an address that took the answer just left takes the next tick's, and not the form", () => {
  const page = {};
  agentPressed(page, 0, TYPED);
  assert.equal(weighSent(page, saying('{"value":"Orchard Lane"}'), 10), "pass");
  agentPressed(page, 1000, { answers: true, form: null, answered: ANSWERS });
  assert.equal(weighSent(page, saying('{"agree":true}'), 1010), "pass");
  assert.equal(weighSent(page, saying(FORM), 1020), "hold");
});

void test("an address the page saved to by itself takes what an answer's press sends", () => {
  const page = {};
  noteSaved(page, sent(), 0);
  agentPressed(page, 100, { answers: true, form: null, answered: ANSWERS });
  assert.equal(weighSent(page, saying(FORM), 110), "pass");
});

void test("a worker's save counts for its page only while no other page may use the worker", () => {
  const [page, other] = [{}, {}];
  const save = { url: `${SITE}/api/worker` };
  noteWorkerSaved([page, other], sent(save), 0);
  agentPressed(page, 100, { answers: true, form: null });
  assert.equal(weighNobodys(sent(save), 110), "hold");
  personActs(page);
  const alone = {};
  noteWorkerSaved([alone], sent(save), 200);
  agentPressed(alone, 300, { answers: true, form: null });
  assert.equal(weighNobodys(sent(save), 310), "pass");
});

void test("a worker takes the file of a page on, and its form waits", () => {
  const page = gave(ANSWERS);
  assert.equal(weighNobodys(saying('{"file":"cv.pdf"}', { id: 92 }), 10), "pass");
  answerOver(page, 1000);
  assert.equal(pressSettled(page, 1000), false);
  assert.equal(weighNobodys(saying(FORM), 1010), "hold");
  assert.equal(stands(page), true);
});

void test("the draft of one form opens no way out for another one that is whole", () => {
  const page = {};
  const address = { url: `${SITE}/apply` };
  const typing = (at: number) =>
    agentPressed(page, at, { answers: true, form: null, file: ANSWERS, typed: true });
  // The form typed in still misses an answer, and its page saves it where it also sends the whole one.
  typing(0);
  assert.equal(weighSent(page, saying('{"pet":"Samir"}', address), 10), "pass");
  for (const at of [100, 10_000]) {
    typing(at);
    assert.equal(weighSent(page, saying(FORM, address), at + 10), "hold");
  }
});

void test("a hold tells what it read of the form that waits, until it is over", () => {
  const page = {};
  agentPressed(page, 0, { answers: true, form: null, file: ANSWERS, typed: true });
  assert.equal(fileHeld(page, 10), ANSWERS);
  assert.equal(fileHeld(page, MOST_MS + 1), undefined);
  // Nothing is read for a button, and no step was taken on the other page.
  agentPressed(page, 0);
  assert.equal(fileHeld(page, 10), undefined);
  assert.equal(fileHeld({}, 10), undefined);
});
