// A slider and a list under a notice that keeps the focus until it is answered, on a real Chromium
// tab: the engine names what stops the keys, and neither moves the field nor answers the notice.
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
    assert.deepEqual(kept, { hours: "0", notice: true });
  },
);
