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
        "Sends as painted in parts": SENDS,
        // The browser itself writes Submit on a button of no words.
        "Sends over a plain submit": SENDS,
        "Takes in a box": TAKES,
        "Takes as it is": TAKES,
        "Takes in a cut box": TAKES,
        // A bar with Submit lies over the end of the window, where the field would come into view.
        "Takes at the end": TAKES,
        // The job's own words and its Apply lie behind these, where no person sees them.
        "Takes in a dialog": TAKES,
        "يأخذ في نافذة": TAKES,
        "Takes over a still page": TAKES,
        "Takes over a page turned off": TAKES,
        "Sends in a dialog": SENDS,
        "يرسل في نافذة": SENDS,
        // A dialog with no ground of its own shows the button behind it.
        "Sends through a clear dialog": SENDS,
        // A ground that is clear or not drawn where the field stands shows it too.
        "Sends in a clear edge": SENDS,
        "Sends past its ground": SENDS,
        "Sends on no ground": SENDS,
        // No press reaches this drawing, which lies over the ground all the same.
        "Sends under a still part": SENDS,
        "Sends under painted words": SENDS,
        "Takes in an edged dialog": TAKES,
        "Opens the modal": TAKES,
        "Takes in a modal": TAKES,
        "Sends in a modal": SENDS,
      },
      given: [
        "Takes in a box",
        "Takes as it is",
        "Takes in a cut box",
        "Takes at the end",
        "Takes in a dialog",
        "يأخذ في نافذة",
        "Takes over a still page",
        "Takes over a page turned off",
        "Takes in an edged dialog",
        "Opens the modal",
        "Takes in a modal",
      ],
    },
  );
});
