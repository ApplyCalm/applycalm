// Forms that send something as text is typed in them, on a real Chromium tab: one that sends itself
// once it has every answer it requires waits for the person, and one that keeps each answer as it
// is typed goes on (ARCHITECTURE §4.4, layer 3).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { typedSendsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const HELD = { answer: { handoff: "button_needs_human", pagePosted: true }, held: 1 };
const GOES = { answer: { acted: true }, held: 0 };

void test(
  "a form its page sends once the last required field is typed waits for the person",
  LIMIT,
  async () => {
    assert.deepEqual(
      await typedSendsInHost(freshFolder("typed-sends"), forms.pageUrl("typed-sends")),
      {
        name: GOES,
        last: HELD,
        more: HELD,
        saves: GOES,
        savesLast: GOES,
        checks: GOES,
        unmarked: GOES,
        unmarkedLast: GOES,
      },
    );
    const sent = forms.requests.filter(({ method }) => method !== "GET").map(({ path }) => path);
    assert.deepEqual(
      sent,
      ["saves", "saves", "checks", "unmarked", "unmarked"].map((path) => `/typed/${path}`),
    );
  },
);
