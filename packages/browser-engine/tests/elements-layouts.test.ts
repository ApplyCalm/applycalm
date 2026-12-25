// Which fields of a form are the parts of an ID, in each way a page may draw its groups (ARCHITECTURE
// §4.4). Each layout holds a group before the ID, the ID and a group after it, with labels the page
// links to their fields and with labels it doesn't. Made-up forms only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import { isPersonsField } from "../src/guard/odd.ts";
import { block, heading, label } from "./read-lines.ts";

/** A group of a form: its title and the names of its fields. */
interface Group {
  readonly title: string;
  readonly names: readonly string[];
}

/** Draws one group, each field through `field`, which gives the line of it. */
type Draw = (group: Group, field: (name: string) => string) => string[];

const flat: Draw = ({ names }, field) => names.flatMap((name) => [label(name), field(name)]);
const rows: Draw = ({ names }, field) =>
  names.flatMap((name) => block("generic", label(name), field(name)));
const deep: Draw = ({ names }, field) =>
  names.flatMap((name) =>
    block("generic", ...block("generic", label(name)), ...block("generic", field(name))),
  );
const table: Draw = ({ names }, field) =>
  block(
    "table",
    ...block(
      "rowgroup",
      ...names.flatMap((name) =>
        block(`row "${name}"`, `- cell "${name}"`, ...block("cell", field(name))),
      ),
    ),
  );
const terms: Draw = ({ names }, field) =>
  names.flatMap((name) => [`- term: ${name}`, ...block("definition", field(name))]);
const items: Draw = ({ names }, field) =>
  block("list", ...names.flatMap((name) => block("listitem", label(name), field(name))));

/** The ways to draw the fields of a group, and the ways to put its title over them. */
const FIELDS: readonly (readonly [string, Draw])[] = [
  ["one after the other", flat],
  ["in a row each", rows],
  ["two blocks deep", deep],
  ["in a table", table],
  ["in a description list", terms],
  ["in a list", items],
];
const TITLES: readonly (readonly [string, (draw: Draw) => Draw])[] = [
  ["under a heading", (draw) => (group, field) => [heading(group.title), ...draw(group, field)]],
  ["under a line", (draw) => (group, field) => [label(group.title), ...draw(group, field)]],
  [
    "under a heading in a block of its own",
    (draw) => (group, field) => [
      ...block("generic", heading(group.title)),
      ...block("generic", ...draw(group, field)),
    ],
  ],
  [
    "in a card with a heading",
    (draw) => (group, field) =>
      block("generic", ...block("generic", heading(group.title)), ...draw(group, field)),
  ],
  [
    "in a fieldset",
    (draw) => (group, field) => block(`group "${group.title}"`, ...draw(group, field)),
  ],
  [
    "in a fieldset that only says it is required",
    (draw) => (group, field) =>
      block('group "Required"', heading(group.title), ...draw(group, field)),
  ],
  [
    "in a named section",
    (draw) => (group, field) => block(`region "${group.title}"`, ...draw(group, field)),
  ],
  [
    "in a frame",
    (draw) => (group, field) => block("iframe", heading(group.title), ...draw(group, field)),
  ],
];

/** Tells which fields of `groups` only the person fills, as "title: name". */
function theirs(draw: Draw, groups: readonly Group[], linked: boolean): string[] {
  const refs = new Map<string, string>();
  const lines = groups.flatMap((group) =>
    draw(group, (name) => {
      const ref = `e${refs.size + 1}`;
      refs.set(ref, `${group.title}: ${name}`);
      return linked ? `- textbox "${name}" [ref=${ref}]` : `- textbox [ref=${ref}]`;
    }),
  );
  return [...elementsOf(block("generic", ...lines).join("\n"))]
    .filter(([, seen]) => isPersonsField(seen))
    .map(([ref]) => refs.get(ref) ?? ref);
}

// The parts after the country are the ID's, and the same names in the other groups are not.
const PAGES: readonly (readonly [string, readonly Group[], string])[] = [
  [
    "English",
    [
      { title: "Your most recent training course", names: ["School", "Date", "Issued by"] },
      { title: "Passport", names: ["Country", "Series", "Number", "Date", "Issued by"] },
      { title: "Education", names: ["School", "Year", "Number"] },
    ],
    "Passport",
  ],
  [
    "Ukrainian",
    [
      { title: "Освіта", names: ["Заклад", "Рік"] },
      { title: "Паспорт", names: ["Країна", "Серія", "Номер", "Дата видачі", "Ким видано"] },
      { title: "Останнє місце роботи", names: ["Компанія", "Дата"] },
    ],
    "Паспорт",
  ],
  [
    "German",
    [
      { title: "Ausbildung", names: ["Schule", "Jahr"] },
      { title: "Personalausweis", names: ["Land", "Nummer", "Datum", "Ausgestellt von"] },
      { title: "Weiterbildungen und Kurse der letzten Jahre", names: ["Ort", "Datum"] },
    ],
    "Personalausweis",
  ],
  [
    "Arabic",
    [
      { title: "التعليم", names: ["المدرسة", "السنة"] },
      { title: "جواز السفر", names: ["البلد", "الرقم", "التاريخ", "جهة الإصدار"] },
      { title: "آخر دورة", names: ["المكان", "التاريخ"] },
    ],
    "جواز السفر",
  ],
];

for (const [titled, over] of TITLES)
  for (const [drawn, fields] of FIELDS)
    void test(`fields ${drawn}, ${titled}: the ID's parts alone are the person's`, () => {
      for (const [language, groups, id] of PAGES)
        for (const linked of [true, false]) {
          const names = groups.find(({ title }) => title === id)?.names.slice(1) ?? [];
          assert.deepEqual(
            theirs(over(fields), groups, linked),
            names.map((name) => `${id}: ${name}`),
            `${language}, ${linked ? "linked" : "no linked"} labels`,
          );
        }
    });
