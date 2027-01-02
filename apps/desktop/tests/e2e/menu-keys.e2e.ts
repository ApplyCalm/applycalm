// A shortcut of the app's menu that the person presses in a page, and a form the page then sends by
// itself, on a real Chromium tab and a made-up site (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, watchFront } from "./app.ts";
import { menuKeysInHost } from "./tab-host-run.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

void test(
  "a form a page sends by itself waits after copy, select all and the zoom, and goes after a paste or another key",
  { timeout: 60_000 },
  async () => {
    const page = forms.pageUrl("choice-posts-here");
    assert.deepEqual(await menuKeysInHost(freshFolder("menu-keys"), page), {
      copy: "held",
      selectAll: "held",
      zoomOut: "held",
      paste: "sent",
      enter: "sent",
      letter: "sent",
    });
    assert.equal(forms.requests.filter((request) => request.submit).length, 3);
  },
);

void test("the host never came to the front while the tests ran", neverInFront);
