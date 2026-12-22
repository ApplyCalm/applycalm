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

void test("a box is ticked only when nothing around it takes the click too", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("field-guard-around"),
    forms.pageUrl("field-guard"),
    [
      box("I have a hat"),
      box("I have a van"),
      box("I have gloves"),
      box("Weekly news"),
      box("I am ready"),
      box("Any day"),
      box("I am on time"),
      box("I am early"),
      box("I own a smoker"),
      box("I own boots"),
      box("I own a ladder"),
    ],
  );
  assert.deepEqual(answers, [...Array.from({ length: 8 }, () => ELSEWHERE), ACTED, ACTED, ACTED]);
  assert.deepEqual(kept, { heard: [], ticked: ["smoker", "boots", "ladder"] });
});
