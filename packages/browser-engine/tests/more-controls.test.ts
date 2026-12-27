// The controls of a list's page that may show more of it, as its read names them (ARCHITECTURE
// §6.6). The guard judges each as it is pressed. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { moreControls } from "../src/more-controls.ts";

const page = (...lines: readonly string[]) =>
  ["- main [ref=e1]:", ...lines.map((line) => `  - ${line}`)].join("\n");

void test("the controls named as ones that show more are found, the plainest names first", () => {
  const tree = page(
    'link "Map Editor" [ref=e2]',
    'button "Show more" [ref=e3]',
    'link "Next" [ref=e4]',
    'link "Next page" [ref=e5]',
    'button "Load more jobs" [ref=e6]',
    'button "المزيد من الوظائف" [ref=e7]',
    'button "Easy Apply" [ref=e8]',
  );
  assert.deepEqual(moreControls(tree), [
    { ref: "e5", sure: true },
    { ref: "e6", sure: true },
    { ref: "e7", sure: true },
    // "Show more" unfolds a text too, and a form's step is named "Next".
    { ref: "e3", sure: false },
    { ref: "e4", sure: false },
  ]);
});

void test("one the page switched off, or that is no button or link, leads nowhere", () => {
  const tree = page(
    'button "Next page" [disabled] [ref=e2]',
    'heading "Load more" [level=2] [ref=e3]',
    'button "Load more"',
    'textbox "Next page" [ref=e4]',
  );
  assert.deepEqual(moreControls(tree), []);
});
