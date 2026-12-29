// Lists whose options hear the mouse's button and no click, as select2's and Chosen's do, on a real
// Chromium tab. A list named by a part of its own alone has no name in the agent's read.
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

void test("an option that hears no click is chosen by the mouse's button", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("mouse-lists"),
    forms.pageUrl("mouse-lists"),
    [
      select("Open application", "Steel gates"),
      select("Open application", "Oak doors"),
      select("Shift", "Dusk"),
      select("Bed", "North"),
      select("Colour", "red"),
      select("Skill", "Carving"),
      select("About you", "1990"),
      select("Preferred town", "Dubai"),
    ],
  );
  assert.deepEqual(answers, [
    {
      refused: "no_such_option",
      options: ["Open application", "Oak doors", "Pine floors"],
      more: false,
    },
    { acted: true },
    { acted: true },
    { refused: "answer_not_kept" },
    // The list offers another colour since.
    { refused: "answer_not_kept", options: ["Blue"], more: false },
    // The read shows none of the words of the next two.
    { acted: true },
    { refused: "sensitive_field" },
    // The page asks something else there since the read.
    { refused: "unknown_element" },
  ]);
  assert.deepEqual(kept, {
    trade: "Oak doors",
    shift: "Dusk",
    bed: "Choose",
    hue: "Choose",
    skill: "Carving",
    born: "Year of birth",
    town: "Town now",
    // The option of the shift went as the button went down on it, and the colour's changed, so the page
    // hears it come up.
    heard: ["click Dusk", "down Dusk", "up", "up"],
  });
});
