// Ways a form could leave without the person's own press that the hold once missed, on a real
// Chromium tab with no playbook (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { gapsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

void test(
  "a page that tries each way past the hold sends nothing without the person's own press",
  LIMIT,
  async () => {
    assert.deepEqual(await gapsInHost(freshFolder("hold-gaps"), forms.pageUrl("hold-gaps")), {
      // The key that pressed a button of the app is none of the page's until it is pressed there.
      holdsKey: { keys: ["keydown Enter", "keyup Enter"], sites: [] },
    });
    const sent = forms.requests
      .filter(({ method }) => method !== "GET")
      .map(({ method, path }) => `${method} ${path}`);
    // The Enter the person pressed in the page.
    assert.deepEqual(sent.toSorted(), ["POST /applications"]);
  },
);
