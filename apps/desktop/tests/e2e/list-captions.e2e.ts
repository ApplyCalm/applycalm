// What the person picked in a list a button opens, as who issued a passport, stays out of the agent's
// read, and an ordinary answer is shown, on a real Chromium tab (ARCHITECTURE §4.4). Made-up data
// only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsReadInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const HIDDEN = ["[hidden]", "Place of issue [hidden]", "Authority [hidden]", "Select", "[hidden]"];
const ISSUERS = ["Orchard Lane", "Town Hall", "Mill Office", "Harbour House"];
const ORDINARY = ["Open School", "Colour Red"];
// The agent was refused here, so what the button shows stays hidden, picked or not.
const REFUSED = "Number [hidden]";
// A button that takes no press is hidden where it may open a list, and shown where it does not.
const LAST = ["[hidden]", "Save draft", "Add another", "Submit"];

/** The names of the buttons the read of `address` shows, after the agent tried to pick in one. */
async function buttonsIn(name: string, hash = "") {
  const { answers, tree } = await actsReadInHost(
    freshFolder(name),
    `${forms.pageUrl("list-captions")}${hash}`,
    [
      { kind: "select", role: "button", name: "[hidden]", option: "Mill Office" },
      { kind: "select", role: "button", name: "Number Select", option: "5" },
    ],
  );
  for (const picked of [...ISSUERS, "1985", "1990"])
    assert.ok(
      !tree.replace("Gardener - Orchard Lane", "").includes(picked),
      `${picked} in ${tree}`,
    );
  const names = [...tree.matchAll(/- '?button "([^"]*)"/g)].map(([, shown]) => shown);
  return { answers, names };
}

void test(
  "the read hides what the person picked for an ID and keeps the label",
  LIMIT,
  async () => {
    assert.deepEqual(await buttonsIn("list-captions"), {
      answers: [{ refused: "sensitive_field" }, { refused: "sensitive_field" }],
      names: [...HIDDEN, ...ORDINARY, REFUSED, ...LAST],
    });
  },
);

void test("an answer of the two letters ID is hidden as any other is", LIMIT, async () => {
  const { names } = await buttonsIn("list-captions-short", "#short");
  assert.deepEqual(names, [...HIDDEN, ...ORDINARY, REFUSED, ...LAST]);
});

void test(
  "on a page that breaks the question to its buttons, those stay hidden",
  LIMIT,
  async () => {
    const { names } = await buttonsIn("list-captions-broken", "#broken");
    // No label is told apart from the answer there, so the names are hidden whole. A button that
    // takes no press can't be told from a list there either.
    const whole = [...HIDDEN, ...ORDINARY, REFUSED, ...LAST].map((shown) =>
      shown.includes("[hidden]") || shown === "Save draft" ? "[hidden]" : shown,
    );
    assert.deepEqual(names, whole);
  },
);

void test(
  "an answer stays hidden once its page asks for no ID and names no list",
  LIMIT,
  async () => {
    const { names } = await buttonsIn("list-captions-changes", "#changes");
    for (const shown of [...ISSUERS, "Place of issue Town Hall", "Authority Mill Office"])
      assert.ok(!names.includes(shown), `${shown} in ${names.join(", ")}`);
    for (const shown of [...ORDINARY, "Add another", "Submit"])
      assert.ok(names.includes(shown), shown);
  },
);

void test(
  "a button that now asks something else, or another one with the same answer, is the agent's",
  LIMIT,
  async () => {
    const { answers, kept, tree } = await actsReadInHost(
      freshFolder("list-captions-next"),
      `${forms.pageUrl("list-captions")}#next`,
      [
        { kind: "select", role: "button", name: "[hidden]", option: "Mill Office" },
        { kind: "click", role: "button", name: "Add another" },
        { kind: "click", role: "button", name: "Next" },
      ],
    );
    assert.deepEqual(answers[0], { refused: "sensitive_field" });
    assert.deepEqual(kept, { pressed: "yes" }, JSON.stringify(answers));
    for (const shown of ["Country Select", "Select a language", "Orchard Lane", "Next"])
      assert.ok(tree.includes(`button "${shown}"`), `${shown} in ${tree}`);
  },
);

void test("an answer stays hidden once its button is named by the label alone", LIMIT, async () => {
  const { tree } = await actsReadInHost(
    freshFolder("list-captions-labels"),
    `${forms.pageUrl("list-captions")}#labels`,
    [{ kind: "select", role: "button", name: "[hidden]", option: "Mill Office" }],
  );
  for (const picked of ["Town Hall", "Next Desk", "Grove Hall", "Quay House"])
    assert.ok(!tree.includes(picked), `${picked} in ${tree}`);
  assert.ok(tree.includes('button "Add another"'), tree);
});

void test(
  "an answer stays hidden after its button showed something else for a moment or was away",
  LIMIT,
  async () => {
    const { answers, kept, tree } = await actsReadInHost(
      freshFolder("list-captions-pauses"),
      `${forms.pageUrl("list-captions")}#pauses`,
      [
        { kind: "select", role: "button", name: "[hidden]", option: "1970" },
        { kind: "click", role: "button", name: "Add another" },
        { kind: "click", role: "button", name: "Add another" },
      ],
    );
    assert.deepEqual(answers[0], { refused: "sensitive_field" });
    assert.deepEqual(kept, { presses: 2 });
    // The read shows both buttons, one still in its place and the other at the form's end.
    const names = [...tree.matchAll(/- '?button "([^"]*)"/g)].map(([, shown]) => shown);
    assert.deepEqual([names[2], names.at(-1)], ["[hidden]", "[hidden]"], tree);
    for (const picked of ["Town Hall", "Mill Office", "Grove Hall", "1971", "1962"])
      assert.ok(!tree.includes(picked), `${picked} in ${tree}`);
  },
);

void test("a button drawn anew while its answer is judged is read again", LIMIT, async () => {
  const { names } = await buttonsIn("list-captions-redraws", "#redraws");
  assert.deepEqual(names, [...HIDDEN, ...ORDINARY, REFUSED, "[hidden]", ...LAST]);
});
