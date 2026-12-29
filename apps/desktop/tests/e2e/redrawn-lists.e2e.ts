// Lists a page draws anew over its own native ones, on a real Chromium tab: such a list may open by the
// space alone, fade as it closes and stand in the native one's label. ApplyCalm chooses there and
// presses nothing else, and a field that asks for the person's own stays theirs.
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

void test(
  "a list drawn over a native one is chosen in, and nothing around it is pressed",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(
      freshFolder("redrawn-lists"),
      forms.pageUrl("redrawn-lists"),
      [
        select("Level", "Doctor"),
        select("Level", "Diploma"),
        select("Course", "Budding"),
        select("Course", "Grafting"),
        select("Pledge", "Weed daily"),
        select("Year", "1990"),
        select("Soil", "Clay"),
        select("Motto", "Grow"),
      ],
    );
    assert.deepEqual(answers, [
      // The arrow key picks there with Alt too, so the space opens it.
      { refused: "no_such_option", options: ["Choose", "School", "Diploma"], more: false },
      ACTED,
      { refused: "no_such_option", options: ["Choose", "Pruning", "Grafting"], more: false },
      ACTED,
      // The label of a box to tick.
      { refused: "drawn_list" },
      { refused: "sensitive_field" },
      ACTED,
      { refused: "drawn_list" },
    ]);
    assert.deepEqual(kept, {
      level: "Diploma",
      course: "Grafting",
      pledge: "Choose",
      year: "Choose",
      soil: "Clay",
      motto: "",
      agreed: false,
      typed: [],
      // What each field showed as its list first closed, which the miss before its pick did.
      closed: { level: "Choose", course: "Choose" },
      pressed: [],
    });
  },
);
