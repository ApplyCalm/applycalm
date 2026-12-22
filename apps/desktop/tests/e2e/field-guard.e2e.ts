// The agent never types or ticks in a field only the person fills, nor in one the page changed
// after the read, on a real Chromium tab (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const ACTED = { acted: true };
const ELSEWHERE = { refused: "acts_elsewhere" };
const box = (name: string) => ({
  kind: "check" as const,
  role: "checkbox",
  name,
  checked: true,
});

const radio = (name: string) => ({ ...box(name), role: "radio" });

const REFUSED = [
  "I have a hat",
  "I have a van",
  "I have gloves",
  "I am ready",
  "Any day",
  "I am on time",
  "I am early",
  "I have a cap",
  "I have a scarf",
  "I have a coat",
].map(box);
// Chromium's label leaves a click on a native box or radio to that field, whichever it names.
const TICKED = [
  ...[
    "Weekly news",
    "I own a smoker",
    "I own boots",
    "I own a ladder",
    "I own socks",
    "I own a net",
  ].map(box),
  radio("I cannot work here"),
  ...["I own hives", "I agree"].map(box),
];

void test("a box is ticked only when nothing around it takes the click too", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("field-guard-around"),
    forms.pageUrl("field-guard"),
    [...REFUSED, ...TICKED],
  );
  const wanted = [...REFUSED.map(() => ELSEWHERE), ...TICKED.map(() => ACTED)];
  assert.deepEqual(
    [...REFUSED, ...TICKED].map(({ name }, at) => [name, answers[at]]),
    [...REFUSED, ...TICKED].map(({ name }, at) => [name, wanted[at]]),
  );
  assert.deepEqual(kept, {
    heard: ["label", "agree"],
    ticked: ["weekly", "smoker", "boots", "ladder", "socks", "net", "work: no", "hives"],
  });
});
