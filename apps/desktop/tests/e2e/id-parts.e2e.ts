// The agent leaves the parts of an ID to the person, as "Number" and "Issued by" under a heading
// that names it, and fills the same parts of anything else, on a real Chromium tab (ARCHITECTURE
// §4.4). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const text = (name: string, typed: string) => ({
  kind: "type" as const,
  role: "textbox",
  name,
  text: typed,
});
const THEIRS = [
  text("Серія", "AB"),
  // A radio group stands between this one and its heading, and a list before the next.
  text("Номер", "123456"),
  text("Number", "123456"),
  text("Issued by", "Orchard Lane"),
  // No label is linked to the last two, and the second is a button that opens a list.
  text("AB", "CD"),
  { kind: "select" as const, role: "button", name: "Select", option: "Orchard Lane" },
];
const ORDINARY = [
  text("Place", "Orchard Lane"),
  text("Date of issue", "2024-05-01"),
  text("Year", "2024"),
  // A question about an ID stands before this one, which asks for a date of its own.
  text("Date", "2024-06-01"),
];

void test(
  "the parts of an ID stay the person's and an ordinary group is filled",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(freshFolder("id-parts"), forms.pageUrl("id-parts"), [
      ...THEIRS,
      ...ORDINARY,
    ]);
    assert.deepEqual(answers, [
      ...THEIRS.map(() => ({ refused: "sensitive_field" })),
      ...ORDINARY.map(() => ({ acted: true })),
    ]);
    assert.deepEqual(kept, {
      series: "",
      nomer: "",
      colour: "",
      number: "",
      by: "",
      line: "",
      place: "Orchard Lane",
      issued: "2024-05-01",
      year: "2024",
      start: "2024-06-01",
      opened: "",
    });
  },
);
