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

const ORDINARY = ["Open School", "Colour Red", "Add another", "Submit"];

/** The names of the buttons the read of `address` shows, after the agent tried to pick in one. */
async function buttonsIn(name: string, hash = "") {
  const { answers, tree } = await actsReadInHost(
    freshFolder(name),
    `${forms.pageUrl("list-captions")}${hash}`,
    [{ kind: "select", role: "button", name: "[hidden]", option: "Mill Office" }],
  );
  for (const picked of ["Orchard Lane", "Town Hall", "Mill Office"])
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
      answers: [{ refused: "sensitive_field" }],
      names: ["[hidden]", "Place of issue [hidden]", "Authority [hidden]", "Select", ...ORDINARY],
    });
  },
);

void test(
  "on a page that breaks the question to its buttons, those stay hidden",
  LIMIT,
  async () => {
    const { names } = await buttonsIn("list-captions-broken", "#broken");
    assert.deepEqual(names, ["[hidden]", "[hidden]", "[hidden]", "Select", ...ORDINARY]);
  },
);
