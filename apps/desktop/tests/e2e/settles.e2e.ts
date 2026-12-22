// A page that takes no press for a moment after each scroll, on a real Chromium tab: the reader
// waits for it, so the agent can act on what it reads. One that keeps the person out stays so.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { settlesInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const thrice = (read: string) => [read, read, read];

void test(
  "a read right after a scroll gives every control its ref, and one the page keeps out has none",
  LIMIT,
  async () => {
    const seen = await settlesInHost(freshFolder("settles"), forms.pageUrl("settles"));
    assert.deepEqual(seen, {
      opened: thrice("Other jobs: , Full name: , City: , Salary: , Next: "),
      typed: [
        { acted: true },
        thrice("Other jobs: , Full name: Rana Haddad, City: , Salary: , Next: "),
      ],
      salary: { acted: true },
      kept: thrice(
        "Other jobs (no ref): , Full name (no ref): [hidden], City (no ref): , Salary (no ref): [hidden], Next (no ref): ",
      ),
      behind: { refused: "unknown_element" },
      city: "",
    });
  },
);
