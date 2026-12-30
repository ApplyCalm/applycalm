// A read waits for a frame the page shows and Playwright has not heard of yet, on a real Chromium
// tab, as the form in a frame of another site's frame is when Playwright has just connected.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { lateFramesInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

void test(
  "the first read shows the form in a frame of a frame that Playwright hears of late",
  LIMIT,
  async () => {
    const page = forms.pageUrl("employer-nested");
    assert.deepEqual(await lateFramesInHost(freshFolder("late-frames"), page), {
      soon: { first: true, second: true, quick: true },
      later: { first: true, second: true, quick: true },
      // The rest of a page is read without a frame that never comes, which is waited for once.
      never: { first: false, second: false, quick: true },
      // A wait that was cut short gave up on no frame, so the next one waits for it.
      cut: true,
    });
  },
);
