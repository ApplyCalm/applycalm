// How a form the person sends with the keyboard ends, on a real Chromium tab and a made-up site no
// playbook knows (ARCHITECTURE §4.7). What the app then does is tested in applied-forms.e2e.ts.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder } from "./app.ts";
import { sendKeysInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

void test(
  "a form sent with Enter arrived unless another key may have changed the page",
  { timeout: 60_000 },
  async () => {
    const page = forms.pageUrl("person-sends");
    assert.deepEqual(await sendKeysInHost(freshFolder("send-keys"), page), {
      enter: "applied",
      stays: "applied",
      shortcut: "applied",
      copies: "applied",
      chooses: "unclear",
      beside: "unclear",
      older: "unclear",
      quits: "unclear",
      quitsSaving: "unclear",
    });
  },
);
