// What a yes to a form of the person's own MCP server sends, and which forms get no card
// (ARCHITECTURE §3.3, "User override"). The shapes are Codex 0.180.0's own.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readElicitation } from "../../src/codex/elicitation.ts";

const form = (properties: Readonly<Record<string, unknown>>, more: object = {}) => ({
  threadId: "thread-1",
  turnId: "turn-1",
  serverName: "made-up-server",
  mode: "form",
  _meta: null,
  message: "May I go on?",
  requestedSchema: { type: "object", properties, ...more },
});

/** What a yes sends for one field, and what the card says of it. Undefined when there is no card. */
function yesTo(field: unknown, key = "choice") {
  const read = readElicitation(form({ [key]: field }));
  if (read === undefined) return undefined;
  assert.ok(read.ask.kind === "server");
  return { sends: read.ask.sends, reply: read.allow({}) };
}
const accepts = (content: unknown) => ({ action: "accept", content, _meta: null });

const oneOf = (...options: readonly (readonly [string, string])[]) =>
  options.map(([value, title]) => ({ const: value, title }));

void test("a choice is read by its title too, and the card shows both", () => {
  const options = oneOf(["1", "Allow once"], ["2", "Always allow"]);
  assert.deepEqual(yesTo({ type: "string", title: "How long?", default: "2", oneOf: options }), {
    sends: '"choice" ("How long?"): "1" ("Allow once")',
    reply: accepts({ choice: "1" }),
  });
  const names = { enum: ["2", "1"], enumNames: ["Always allow", "Allow once"] };
  assert.deepEqual(yesTo({ type: "string", default: "2", ...names }), {
    sends: '"choice": "1" ("Allow once")',
    reply: accepts({ choice: "1" }),
  });
});

void test("a choice that lasts, or does not say it is for once, gets no card", () => {
  const fields = [
    { default: "2", oneOf: oneOf(["2", "Always allow"]) },
    { oneOf: oneOf(["allow", "Allow for this session"]) },
    { oneOf: oneOf(["always", "Allow once"]) },
    { oneOf: oneOf(["allow_all", "Allow"]) },
    { default: "2", oneOf: oneOf(["2", "Immer erlauben"]) },
    { default: "wide", enum: ["wide", "narrow"] },
    { enum: ["allow", "until_restart"], title: "Remember this?" },
    { enum: [] },
  ];
  for (const field of fields)
    assert.equal(yesTo({ type: "string", ...field }), undefined, JSON.stringify(field));
});

void test("a box that turns later questions off goes back unticked", () => {
  const boxes = [
    ["dont_ask_again", { title: "Don't ask again", default: true }],
    ["dontAskAgain", { default: true }],
    ["remember", { description: "Remember my choice for future requests" }],
  ] as const;
  for (const [key, more] of boxes)
    assert.deepEqual(yesTo({ type: "boolean", ...more }, key)?.reply, accepts({ [key]: false }));
});

void test("a box whose unticked state could last gets no card, nor one that says something else", () => {
  const boxes = [
    ["ask_every_time", { default: true }],
    ["forget", { title: "Do not remember this", default: true }],
    ["everything", { default: true }],
    ["confirm", { default: false }],
  ] as const;
  for (const [key, more] of boxes)
    assert.equal(yesTo({ type: "boolean", ...more }, key), undefined, key);
});

void test("a field with nothing in it, or with a part that is not known, gets no card", () => {
  for (const field of [
    { type: "string" },
    { type: "string", default: "" },
    { type: "string", default: null },
    { type: "string", default: "for this session" },
    { type: "number", title: "Days until it expires", default: 365 },
    { type: "array", items: { type: "string" }, default: ["a"] },
    { type: "string", default: "archive", "x-means": "everything" },
  ])
    assert.equal(yesTo(field), undefined, JSON.stringify(field));
  const known = { from: { type: "string", default: "archive" } };
  assert.equal(readElicitation(form(known, { required: ["to"] })), undefined);
  assert.equal(readElicitation(form(known, { anyOf: [] })), undefined);
});

void test("each field a yes fills has a line of its own, whatever its name", () => {
  const properties = JSON.parse(
    '{"__proto__":{"type":"string","default":"a"},"count":{"type":"integer","default":2}}',
  );
  const read = readElicitation(form(properties));
  assert.ok(read?.ask.kind === "server");
  assert.equal(read.ask.sends, '"__proto__": "a"\n"count": 2');
  const sent = JSON.stringify(read.allow({}));
  assert.equal(sent, '{"action":"accept","content":{"__proto__":"a","count":2},"_meta":null}');
});
