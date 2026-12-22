// File fields a page lays over a look of its own, on a real Chromium tab: one drawn as a button that
// sends takes no file, and any other takes it (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { fileCoversInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const SENDS = { refused: "not_a_file_field" };
const TAKES = { acted: true };

void test("a file field drawn as a button that sends takes no file", LIMIT, async () => {
  assert.deepEqual(
    await fileCoversInHost(freshFolder("file-covers"), forms.pageUrl("file-covers")),
    {
      answers: {
        "Sends in a box": SENDS,
        "Sends over a button": SENDS,
        "Sends in a cut box": SENDS,
        "Sends under a drawing": SENDS,
        "Sends over a value": SENDS,
        "Sends as painted": SENDS,
        "Takes in a box": TAKES,
        "Takes as it is": TAKES,
        "Takes in a cut box": TAKES,
        // A bar with Submit lies over the end of the window, where the field would come into view.
        "Takes at the end": TAKES,
      },
      given: ["Takes in a box", "Takes as it is", "Takes in a cut box", "Takes at the end"],
    },
  );
});
