// Pages that send something once a file field has its file, on a real Chromium tab: one that sends
// the form waits for the person, and one that keeps the file goes on (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { fileSendsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const HELD = { answer: { handoff: "button_needs_human", pagePosted: true }, held: 1 };
const GOES = { answer: { acted: true }, held: 0 };

void test("a page that sends its form once it has a file waits for the person", LIMIT, async () => {
  assert.deepEqual(await fileSendsInHost(freshFolder("file-sends"), forms.pageUrl("file-sends")), {
    held: {
      "Sends over parts": HELD,
      "Sends in a wide label": HELD,
      "Sends as JSON": HELD,
      "Sends as an address": HELD,
      "Sends while empty": HELD,
      "Keeps the file": GOES,
      "Asks where to keep it": GOES,
      "Keeps the bytes": GOES,
    },
    answered: ["file", "asks", "bytes"],
    far: { answer: { refused: "persons_tab" }, scrolled: 0 },
    unread: { refused: "not_a_file_field" },
  });
  const sent = forms.requests.filter(({ method }) => method !== "GET").map(({ path }) => path);
  assert.deepEqual(sent, ["/file/file", "/file/asks", "/file/bytes"]);
});
