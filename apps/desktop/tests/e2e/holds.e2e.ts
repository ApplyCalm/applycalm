// How the hold after a press of the agent's lasts and ends, and what a page can carry past it, on a
// real Chromium tab with no playbook. What is held at all is tested in steps.e2e.ts.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { holdsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const POSTED = { handoff: "button_needs_human", pagePosted: true };
const SITE = new URL(forms.pageUrl("holds")).host;
const OTHER = SITE.replace("127.0.0.1", "localhost");
const STAYS = { answer: POSTED, sites: [SITE], stays: true };

void test(
  "what a page tried after the agent's press waits until the person acts, however the page goes on",
  LIMIT,
  async () => {
    assert.deepEqual(await holdsInHost(freshFolder("holds"), forms.pageUrl("holds")), {
      // The page's own move keeps the hold, and the person's Reload ends it. Where it was stopped, it
      // is held again as it leaves and on the page after.
      reloads: { itself: true, reloaded: false },
      // A field added as the form leaves, a press on a picture, and a field in a shadow root.
      adds: STAYS,
      pictured: STAYS,
      shadowed: STAYS,
      // The request its page ended comes back on no line.
      ends: [SITE],
      spreads: { goesOn: true, still: true, sites: [SITE, OTHER] },
      drafts: ["PUT /draft", "POST /applications"],
      freezes: { woke: true, kept: "sent" },
      submits: { answer: POSTED, sent: "sent" },
      frames: { heard: "near", near: true, bare: true, apart: false },
    });
    const sent = forms.requests.filter(
      ({ method, path }) => method === "POST" && path !== "/parts",
    );
    // The form with its draft, what the other tab sent, and the person's own.
    assert.deepEqual(sent.map(({ path }) => path).toSorted(), [
      "/applications",
      "/applications",
      "/applications",
    ]);
  },
);
