// What the app asks a page's debugger to hold for a step, it lets go of after, on a real Chromium
// tab: a person keeps a page open for hours, and a turn or a phone repeats the same steps on it.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { handlesInHost } from "./tab-host-run.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

void test("a step that runs again and again holds nothing more of the page", LIMIT, async () => {
  assert.deepEqual(await handlesInHost(freshFolder("handles"), forms.pageUrl("frame-sites")), {
    password: { more: 0, gave: true },
    typed: { more: 0, gave: { acted: true } },
    // Playwright itself keeps the field of each file it gives a page.
    file: { more: 3, gave: { acted: true } },
    refused: { more: 0, gave: { failed: "Error: Cannot type text into input[type=number]" } },
    reused: { more: 0, gave: { refused: "sensitive_field" } },
    lostFirst: { more: 0, lost: 5 },
    lostLast: { more: 0, lost: 5 },
    // A read that is thrown away, as its frames never hold still.
    thrownAway: { more: 0, gave: { refused: "page_changed" } },
    // One that loses some of its frames while it asks for the document of each.
    halfRead: { more: 0, lost: true, found: true },
    focus: { more: 0, gave: "text" },
    letter: { more: 0, gave: "sent" },
    key: { more: 0, gave: "sent" },
    outline: { ended: "It could not be hidden", left: 0 },
  });
});

void test("the app never came to the front while the tests ran", neverInFront);
