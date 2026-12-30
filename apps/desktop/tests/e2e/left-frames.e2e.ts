// The app forgets a frame that left its page, and leaves a tab as it is once its emptying was
// called off, on a real Chromium tab.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { leftFramesInHost } from "./tab-host-run.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

void test(
  "a frame or a tab that left takes its form's load along, and a tab called off keeps its pages",
  LIMIT,
  async () => {
    const page = forms.pageUrl("frame-sites");
    assert.deepEqual(await leftFramesInHost(freshFolder("left-frames"), page), {
      form: { before: true, after: false },
      stopped: { ended: true, address: `${page}?again`, pages: 2 },
      closed: { before: true, after: false },
    });
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
