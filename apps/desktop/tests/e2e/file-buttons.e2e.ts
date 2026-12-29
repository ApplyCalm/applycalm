// Pages that make their file field only once a button is pressed, on a real Chromium tab. An upload
// presses the button and gives the file to the field the page opens (ARCHITECTURE §4.4). The
// buttons that give it none are in file-buttons-refused.e2e.ts.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { fileButtonsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const given = (kind: string) => ({
  answer: { acted: true },
  got: [`${kind} cv.pdf`, `sent ${kind}`],
  pressed: 1,
  held: 0,
});

void test(
  "a button that makes its file field takes the file the agent gives it",
  LIMIT,
  async () => {
    const address = forms.pageUrl("file-buttons");
    const seen = await fileButtonsInHost(freshFolder("file-buttons"), address, "file-buttons");
    const waits = { handoff: "button_needs_human", pagePosted: true };
    assert.deepEqual(seen, {
      "Dateien hochladen": given("placed"),
      // Its field never stands in the page.
      "Upload CV": given("apart"),
      "Attach file": given("late"),
      "Choose file": given("placed"),
      // It sends the whole form once it has the file, which waits as with any file field.
      "Upload documents": { answer: waits, got: ["form cv.pdf"], pressed: 1, held: 1 },
    });
    const sent = forms.requests.filter(({ method }) => method !== "GET").map(({ path }) => path);
    assert.deepEqual(sent, ["/file/placed", "/file/apart", "/file/late", "/file/placed"]);
  },
);
