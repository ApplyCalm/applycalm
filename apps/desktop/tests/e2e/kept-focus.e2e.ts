// A slider and a list under a notice that keeps the focus until it is answered, on a real Chromium
// tab: the engine names what stops the keys, and neither moves the field nor answers the notice. A
// number typed onto the slider needs no focus, and one it cannot show never reaches it.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const press = (name: string) => ({
  kind: "press" as const,
  role: "slider",
  name,
  key: "ArrowRight",
});

const type = (name: string, text: string) => ({
  kind: "type" as const,
  role: "slider",
  name,
  text,
});

void test(
  "a field whose focus a notice takes is named so, and the notice stays",
  LIMIT,
  async () => {
    const page = forms.pageUrl("kept-focus");
    const { answers, kept } = await actsInHost(freshFolder("kept-focus"), page, [
      press("Hours a week"),
      press("Old hours"),
      { kind: "select", role: "combobox", name: "Depot", option: "North" },
    ]);
    assert.deepEqual(answers, [
      { refused: "focus_taken" },
      // It takes no focus from anyone, as it is switched off.
      { refused: "not_focusable" },
      { refused: "focus_taken" },
    ]);
    assert.deepEqual(kept, {
      heard: [],
      hours: "0",
      weeks: "2",
      days: "1",
      card: "0",
      any: "0",
      notice: true,
    });
  },
);

void test(
  "a slider takes a number it can show, and names its numbers for any other",
  LIMIT,
  async () => {
    const page = forms.pageUrl("kept-focus");
    const { answers, kept } = await actsInHost(freshFolder("kept-focus-typed"), page, [
      type("Hours a week", "20"),
      type("Hours a week", "41"),
      type("Hours a week", "full time"),
      type("Hours a week", " "),
      // Within its ends, and between two of its steps.
      type("Notice weeks", "5"),
      type("Card", "4111111111111111.0"),
      // The browser rounds it to the same number.
      type("Any", "4111111111111110.9"),
      // It takes two at most once it has the focus.
      type("Days a week", "5"),
    ]);
    const hours = { refused: "not_on_slider", least: 0, most: 40, step: 1 };
    assert.deepEqual(answers, [
      { acted: true },
      hours,
      hours,
      hours,
      { refused: "not_on_slider", least: 2, most: 10, step: 4 },
      { refused: "bank_number" },
      { refused: "bank_number" },
      { refused: "answer_not_kept" },
    ]);
    // Playwright sets the number in a world of its own, so the page hears of none this way.
    assert.deepEqual(kept, {
      heard: [],
      hours: "20",
      weeks: "2",
      days: "2",
      card: "0",
      any: "0",
      notice: true,
    });
  },
);
