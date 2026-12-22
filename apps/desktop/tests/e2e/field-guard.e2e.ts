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
  // Another label of the field the click reaches gives it a name of its own.
  "I own a kite",
  "I can swim",
  "I own a rope",
  // What names the inner box is its label or its text.
  "I have a shawl",
  "I have a cloak",
  "I own boots",
  // The field has no name to compare.
  "I own a ladder",
].map(box);
// Chromium's label leaves a click on a native box or radio to that field, whichever it names.
const TICKED = [
  ...[
    "Weekly news",
    "I own a smoker",
    "I own socks",
    "I own a net",
    // The drawn box and its field are named by two elements that say the same.
    "I own a lamp",
    "I own a saw",
    // What the page hides from the name, or marks a required box with, makes no other box of it.
    "I own a drill",
    "I own a kettle",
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
    ticked: [
      "weekly",
      "smoker",
      "socks",
      "net",
      "work: no",
      "hives",
      "lamp",
      "saw",
      "drill",
      "kettle",
    ],
  });
});

void test("what a label of another field sends on a tick waits for the person", LIMIT, async () => {
  const seen = await actsInHost(freshFolder("field-guard-sends"), forms.pageUrl("field-guard"), [
    box("I own a veil"),
  ]);
  assert.deepEqual(seen, {
    answers: [{ handoff: "button_needs_human", pagePosted: true }],
    kept: { heard: [], ticked: ["veil"] },
  });
  assert.deepEqual(
    forms.requests.filter(({ submit }) => submit),
    [],
  );
});
