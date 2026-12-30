// How a pick in a drawn list ends, on a real Chromium tab: a key closes only a list that is open,
// a pick counts by what its field then shows, and no words the agent typed stay in it.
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
  // An agent says this of a word such as "Crate", which no form asks with.
  means: "the kind of tool",
  option,
});
const ACTED = { acted: true };
const NOT_KEPT = { refused: "answer_not_kept" };

/** Each pick with what it answers. */
const PICKS = [
  // The list closed by itself, so no key reaches it.
  [select("Crate", "Oak crate"), ACTED],
  // The key that closed the list took the answer back.
  [select("Barrel", "Oak barrel"), NOT_KEPT],
  // An option that shows no text is known by its label.
  [select("Colour", "Red"), ACTED],
  [select("Colour", "Green"), ACTED],
  [select("Ribbon", "Blue"), NOT_KEPT],
  [select("Depot", "South depot"), ACTED],
  // The keys stand on this option, which says it is chosen, though the field does not show it.
  [select("Crops", "Beans"), ACTED],
  // Now the field shows it, so it is not pressed again.
  [select("Crops", "Beans"), ACTED],
  // The field shows only how many are chosen, and this one stays among them.
  [select("Skills", "Sorting"), ACTED],
  // The press takes it out, and the field then shows the other one, whose words it begins with.
  [select("Tools", "React Native"), ACTED],
  [select("Towns", "Cambridge (US)"), ACTED],
  // The page drew its list again as another element, so its words, and those typed, are no answer.
  [select("Shed", "North shed"), NOT_KEPT],
  [select("Gate", "North gate"), NOT_KEPT],
  [select("Lane", "Mill lane"), NOT_KEPT],
  [select("Pier", "Harbour"), { refused: "field_changed" }],
  [select("Street", "High street"), ACTED],
  // Its words stand in a shadow root.
  [select("What next", "Submit application"), { refused: "drawn_list" }],
  [select("What next", "Wait here"), ACTED],
] as const;

void test("a pick ends as its field shows it, with its list closed", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("pick-ends"),
    forms.pageUrl("pick-ends"),
    PICKS.map(([step]) => step),
  );
  assert.deepEqual(
    answers.map((answer, at) => [PICKS[at]?.[0].name, answer]),
    PICKS.map(([{ name }, answer]) => [name, answer]),
  );
  assert.deepEqual(kept, {
    crops: ["Beans"],
    skills: ["Pruning", "Sorting"],
    tools: ["React", "React Native"],
    towns: ["Cambridge (UK)", "Cambridge (US)"],
    depot: "South depot",
    values: {
      crate: "Oak crate",
      barrel: "",
      colour: "",
      ribbon: "",
      depot: "",
      crops: "",
      skills: "",
      tools: "",
      towns: "",
      shed: "",
      gate: "",
      lane: "Old lane",
      pier: "",
      street: "High street",
      "what-next": "Wait here",
    },
    open: [],
    log: ["Wait here"],
  });
});

void test("a pick in a page written as XML is read back too", LIMIT, async () => {
  const page = forms.pageUrl("pick-xml");
  const { answers, kept } = await actsInHost(freshFolder("pick-xml"), page, [
    select("Mill", "Hill mill"),
  ]);
  assert.deepEqual([answers, kept], [[ACTED], "Hill mill"]);
});
