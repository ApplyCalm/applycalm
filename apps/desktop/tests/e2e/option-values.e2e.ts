// What an option sends counts as what it shows, on a real Chromium tab, so the agent picks none
// that sends an account number (ARCHITECTURE §4.4). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const select = (name: string, option: string) => ({
  kind: "select" as const,
  role: "combobox",
  name,
  option,
});
const TEA = "How do you like your tea?";

void test(
  "an option that sends an account number is refused, and one that reads as an answer is picked",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(
      freshFolder("option-values"),
      forms.pageUrl("option-values"),
      [
        select("Pay day", "The first of the month"),
        select("Pay day", "The last of the month"),
        select(TEA, "Strong"),
        select(TEA, "Fine"),
        { kind: "check", role: "radio", name: "Fine", checked: true },
      ],
    );
    assert.deepEqual(answers, [
      { refused: "bank_number" },
      { acted: true },
      { refused: "bank_number" },
      { acted: true },
      { acted: true },
    ]);
    assert.deepEqual(kept, { day: "last", taste: "Fine", starts: "fine", open: [] });
  },
);
