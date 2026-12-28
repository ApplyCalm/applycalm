// Boxes a page keeps read-only, on a real Chromium tab: one that only its calendar fills is named so
// at once, and one that opens as a person goes there takes the text.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const type = (name: string, text: string) => ({
  kind: "type" as const,
  role: "textbox",
  name,
  text,
});

void test("a read-only box is refused as one, unless it opens with the focus", LIMIT, async () => {
  const page = forms.pageUrl("read-only-boxes");
  const { answers, kept } = await actsInHost(freshFolder("read-only-boxes"), page, [
    type("Email", "rana.haddad@example.com"),
    type("Start date", "2027-02-01"),
    type("First name", "Rana"),
    type("Town", "Cork"),
    type("Old notes", "None"),
  ]);
  assert.deepEqual(answers, [
    { acted: true },
    { refused: "read_only" },
    { acted: true },
    { acted: true },
    // One that is switched off is no read-only box, and may still be switched on.
    { failed: "Timeout 5000ms exceeded." },
  ]);
  assert.deepEqual(kept, {
    email: "rana.haddad@example.com",
    start: "",
    first: "Rana",
    town: "Cork",
    opened: 1,
    // It is left again, so its calendar lies over nothing.
    calendar: false,
  });
});
