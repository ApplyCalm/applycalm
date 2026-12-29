// The words of an option in a drawn list, on a real Chromium tab: those a person sees, less what the
// page keeps hidden in it, such as a tip that says them once more. A tip that opens under the pointer
// and a tick that shows on a chosen option change what it shows, and not which one it is.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const select = (name: string, option: string) => ({
  kind: "select" as const,
  role: "combobox",
  name,
  option,
});
const ACTED = { acted: true };
const PICKS = [
  select("Nearest hive", "Cork, Ireland"),
  select("Nearest hive", "Dublin, Ireland"),
  select("Second hive", "Dublin, Ohio"),
  select("Third hive", "Dublin, Ohio"),
  select("Country code", "+2"),
  select("Country code", "Otherland +1"),
  select("Workplace", "Remote"),
  select("Tools", "Smoker"),
  select("Tools", "Veil"),
  select("Home code", "Otherland +1"),
  select("Work code", "Otherland +1"),
  select("Summer hive", "Dublin"),
  select("Summer hive", "Dublin Dublin, Ohio"),
  select("Other hives", "Dublin, IrelandDublin, Ireland"),
  select("Degree", "Bachelor of Sci…"),
  select("Hive number", "many-5999"),
];

void test("an option is read and picked by the words a person sees", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("option-words"),
    forms.pageUrl("option-words"),
    PICKS,
  );
  assert.deepEqual(answers, [
    { refused: "no_such_option", options: ["Dublin, Ireland", "Dublin, Ohio"], more: false },
    ACTED,
    ACTED,
    ACTED,
    // Both show "+1", so each is told apart by all it holds.
    { refused: "no_such_option", options: ["Testland +1", "Otherland +1"], more: false },
    ACTED,
    { refused: "no_such_option", options: ["Remote (Testland only)", "Orchard"], more: false },
    ACTED,
    ACTED,
    ACTED,
    // The field shows "+1" before and after, so nothing proves that the press was heard.
    { refused: "answer_not_kept" },
    // One tip is open and the other is not, and "Dublin" is still the name of both.
    {
      refused: "no_such_option",
      options: ["Dublin Dublin, Ireland", "Dublin Dublin, Ohio"],
      more: false,
    },
    ACTED,
    ACTED,
    ACTED,
    ACTED,
  ]);
  assert.deepEqual(kept, {
    hover: ["Dublin, Ireland"],
    class: ["Dublin, Ohio"],
    fades: ["Dublin, Ohio"],
    code: ["Otherland "],
    tools: ["Smoker", "Veil"],
    gone: ["Otherland "],
    held: ["Otherland "],
    alike: ["Dublin"],
    closes: ["Dublin, Ireland"],
    degree: ["Bachelor of Sci…"],
    many: ["Hive 6000"],
  });
});
