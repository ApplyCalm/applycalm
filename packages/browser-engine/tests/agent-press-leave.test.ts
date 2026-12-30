// What a page may send as the agent leaves the field it typed in, before an act of another kind
// (ARCHITECTURE §4.4, layer 3). A real tab does so in apps/desktop/tests/e2e/typed-sends.e2e.ts.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  agentPressed,
  answerOver,
  letGoJust,
  personActs,
  personLetsGo,
  pressedPages,
  type PressKind,
  type Sent,
  stands,
  triedIn,
  weighNobodys,
  weighSent,
} from "../src/agent-press.ts";

const SITE = "https://orchard-lane.example";
const FORM = '{"who":"Mira Haddad","town":"Orchard Lane"}';
const ANSWERS = { names: ["full_name", "town"], values: ["Mira Haddad"] };
const LEAVES: PressKind = {
  answers: true,
  form: { names: ANSWERS.names },
  file: ANSWERS,
  typed: true,
  leaves: "Orchard Lane",
};
const TICKS: PressKind = { answers: true, form: null, answered: ANSWERS };
// A worker's send counts for every press at once, so no test leaves one to the next.
beforeEach(() => {
  for (const page of pressedPages(0)) personActs(page);
});
let ids = 0;
const saying = (text: string, more: Partial<Sent> = {}): Sent => ({
  id: (ids += 1),
  method: "POST",
  url: `${SITE}/api/step`,
  type: "xhr",
  body: [{ bytes: Buffer.from(text) }],
  ...more,
});
/** A page whose field the agent leaves at 0. */
const left = (more: PressKind = {}, page: object = {}) => {
  agentPressed(page, 0, { ...LEAVES, ...more });
  return page;
};
const CODE = Buffer.from(FORM).toString("base64");

void test("the answer a field held goes alone as the agent leaves it", () => {
  for (const body of ['{"value":"Orchard Lane"}', '{"field":"town","value":" ORCHARD lane "}'])
    assert.equal(weighSent(left(), saying(body), 10), "pass", body);
  // A worker may send it for its page.
  assert.equal(
    weighNobodys(saying('{"value":"Orchard Lane"}'), 10, () => true),
    "pass",
  );
});

void test("all that is not shown to be the one answer waits as the agent leaves its field", () => {
  const held = [
    FORM,
    '{"value":"Orchard Lane","all":"name: mira haddad"}',
    // A page that says nothing of the answer may say all of the form in a code.
    '{"agree":true}',
    `{"value":"Orchard Lane","state":"${CODE}"}`,
    "Orchard Lane",
    "",
  ];
  for (const body of held) assert.equal(weighSent(left(), saying(body), 10), "hold", body);
  const file = { body: [{ bytes: Buffer.from('{"value":"Orchard Lane"}') }, {}] };
  assert.equal(weighSent(left(), saying("", file), 10), "hold");
  const answer = '{"value":"Orchard Lane"}';
  assert.equal(weighSent(left({ file: null }), saying(answer), 10), "hold");
  assert.equal(weighSent(left({ leaves: "" }), saying('{"value":""}'), 10), "hold");
});

void test("another tab the page can reach sends nothing as the agent leaves a field", () => {
  const other = {};
  agentPressed({}, 0, LEAVES, [other]);
  // Its own form may say the same words, and was not read.
  assert.equal(weighSent(other, saying('{"value":"Orchard Lane"}'), 10), "hold");
  const mayUse = (page: object) => page === other;
  assert.equal(weighNobodys(saying('{"value":"Orchard Lane"}'), 10, mayUse), "hold");
});

void test("a page tells whether it tried to send since the agent's last act, and not before", () => {
  const page = left();
  assert.equal(triedIn(page), false);
  assert.equal(weighSent(page, saying(FORM), 10), "hold");
  assert.equal(triedIn(page), true);
  // The hold of the try before stands, though the page sent nothing as the next field was left.
  left({}, page);
  assert.deepEqual([stands(page), triedIn(page)], [true, false]);
  assert.equal(weighSent(page, saying('{"value":"Orchard Lane"}'), 20), "hold");
  assert.equal(triedIn(page), true);
  assert.equal(triedIn({}), false);
});

void test("what a page sends late for the field left counts as the next act's, and is no save", () => {
  const page = left();
  agentPressed(page, 400, TICKS);
  assert.equal(weighSent(page, saying('{"value":"Orchard Lane"}'), 600), "hold");
  personActs(page);
  agentPressed(page, 20_000, TICKS);
  assert.equal(weighSent(page, saying(FORM), 20_010), "hold");
});

void test("a hold that an act without a press leaves behind ends as the next act starts", () => {
  const page = left();
  answerOver(page, 300);
  assert.deepEqual(pressedPages(300), []);
});

void test("a press of the agent's in a page that reaches none of this one leaves what the person let go", () => {
  const [page, opener, other] = [{}, {}, {}];
  personLetsGo(page, 20);
  agentPressed(other, 25);
  assert.equal(
    letGoJust(page, 30, () => [opener]),
    true,
  );
  assert.equal(letGoJust(page, 30), false, "what no page owns may come of it");
  agentPressed(opener, 26);
  assert.equal(
    letGoJust(page, 30, () => [opener]),
    false,
  );
  assert.equal(
    letGoJust(page, 30, () => []),
    true,
  );
  agentPressed(page, 27);
  assert.equal(
    letGoJust(page, 30, () => []),
    false,
  );
  for (const each of [page, opener, other]) personActs(each);
});
