import assert from "node:assert/strict";
import { test } from "node:test";
import {
  changed,
  following,
  hasSavedSecret,
  holds,
  issuesOf,
  isShut,
  isNewSecret,
  kept,
  leftRow,
  newRow,
  putBack,
  removed,
  rowsOf,
  sameVariables,
  savedBy,
  stillSaved,
  toSave,
  type VariableRow,
  waitsForValue,
} from "../../../../src/renderer/settings/providers/variable-rows.ts";

const PLAIN = { name: "SAMPLE_URL", sensitive: false, value: "https://one.example" } as const;
const LOCKED = { name: "SAMPLE_KEY", sensitive: true } as const;
const issueOf = (row: VariableRow, rows: readonly VariableRow[]) => issuesOf(rows).get(row.id);

void test("a saved variable keeps its row, and a locked one says its value is kept", () => {
  const rows = rowsOf([PLAIN, LOCKED]);
  assert.deepEqual(
    rows.map(({ id: _id, ...row }) => row),
    [
      { ...PLAIN, was: PLAIN },
      { ...LOCKED, value: "", savedAs: LOCKED.name, was: LOCKED },
    ],
  );
  assert.deepEqual(savedBy(rows), [PLAIN, LOCKED]);
  assert.ok(holds(rows, [PLAIN, LOCKED]));
  assert.deepEqual(rows.map(isShut), [false, true]);
});

void test("untouched rows follow the settings, and each keeps its place", () => {
  const rows = rowsOf([PLAIN, LOCKED]);
  const other = { ...PLAIN, value: "https://two.example" };
  const added = { ...PLAIN, name: "SAMPLE_OTHER" };
  const next = following(rows, [LOCKED, other, added]);
  assert.deepEqual(
    next.map(({ was }) => was),
    [other, LOCKED, added],
  );
  assert.equal(next[0]?.value, other.value);
  assert.deepEqual(
    next.map(({ id }) => id).slice(0, 2),
    rows.map(({ id }) => id),
  );
  assert.deepEqual(following(rows, [LOCKED]), rows.slice(1));
});

void test("what the person typed and has not saved outlives every answer of the app", () => {
  const [url, key] = rowsOf([PLAIN, LOCKED]);
  assert.ok(url && key);
  const other = { ...PLAIN, name: "SAMPLE_OTHER" };
  // A row still being typed, one with a wrong name, one refused, and two changed after their save.
  const typing = changed(newRow(), { name: "SAMPLE_HALF" });
  const wrong = changed(newRow(), { name: "1-SAMPLE", value: "made-up" });
  const refused = changed(newRow(), { name: "SAMPLE_TOKEN", value: "made-up" });
  const touched = [
    typing,
    wrong,
    refused,
    changed(url, { value: "https://typed.example" }),
    changed(key, { value: "made-up" }),
  ];
  const next = following(touched, [PLAIN, LOCKED, other]);
  assert.deepEqual(next.slice(0, touched.length), touched);
  assert.deepEqual(next.at(-1)?.was, other);
  // Gone from the settings, a changed one is a new variable, and no value of it is kept any more.
  const [left, locked] = following(
    [changed(url, { name: "SAMPLE_NEXT" }), changed(key, { name: "SAMPLE_NEW" })],
    [],
  );
  assert.ok(left && locked);
  assert.deepEqual([left.was, left.name], [undefined, "SAMPLE_NEXT"]);
  assert.deepEqual([locked.was, locked.savedAs], [undefined, undefined]);
});

void test("a new row is locked, and saves nothing until it has a name and a value", () => {
  const row = newRow();
  assert.equal(row.sensitive, true);
  const [first] = rowsOf([PLAIN]);
  assert.ok(first);
  assert.deepEqual(savedBy([first, row]), [PLAIN]);
  const named = changed(row, { name: "SAMPLE_KEY" });
  assert.equal(issueOf(named, [first, named]), undefined);
  assert.deepEqual(savedBy([first, named]), [PLAIN]);
  const whole = changed(named, { value: "made-up" });
  assert.deepEqual(savedBy([first, whole]), [PLAIN, { ...LOCKED, value: "made-up" }]);
  // A plain variable may be empty, as in a shell.
  const plain = changed(named, { sensitive: false });
  assert.deepEqual(savedBy([plain]), [{ name: "SAMPLE_KEY", sensitive: false, value: "" }]);
});

void test("a name that is no variable, or that another row has, holds back its own row alone", () => {
  const [first] = rowsOf([PLAIN]);
  assert.ok(first);
  const wrong = changed(newRow(), { name: "1-SAMPLE" });
  assert.equal(issueOf(wrong, [first, wrong]), "name");
  assert.deepEqual(savedBy([wrong, first]), [PLAIN]);
  const nameless = changed(newRow(), { value: "made-up" });
  assert.equal(issueOf(nameless, [first, nameless]), "name");
  const twice = changed(newRow(), { name: PLAIN.name, value: "made-up" });
  assert.equal(issueOf(twice, [first, twice]), "twice");
  // The saved one keeps the name wherever it stands, as the other would take its value's place.
  assert.equal(issueOf(first, [twice, first]), undefined);
  assert.equal(issueOf(twice, [twice, first]), "twice");
  assert.deepEqual(savedBy([twice, first]), [PLAIN]);
});

void test("a saved variable stays as it is saved while its new name is wrong", () => {
  const [url, key] = rowsOf([PLAIN, LOCKED]);
  assert.ok(url && key);
  const misnamed = changed(url, { name: "1-SAMPLE" });
  assert.deepEqual(savedBy([misnamed, key]), [PLAIN, LOCKED]);
  const same = changed(url, { name: LOCKED.name });
  assert.equal(issueOf(same, [same, key]), "twice");
  assert.deepEqual(savedBy([same, key]), [PLAIN, LOCKED]);
  // No other row takes the old name meanwhile, as the value saved under it would go.
  const other = changed(newRow(), { name: PLAIN.name, value: "made-up", sensitive: false });
  const rows = [misnamed, key, other];
  assert.equal(issueOf(other, rows), "taken");
  assert.deepEqual(savedBy(rows), [PLAIN, LOCKED]);
  const renamed = changed(misnamed, { name: "SAMPLE_NEXT" });
  assert.deepEqual(savedBy([renamed, key, other]), [
    { ...PLAIN, name: "SAMPLE_NEXT" },
    LOCKED,
    { ...PLAIN, value: "made-up" },
  ]);
});

void test("where nothing can be encrypted, a locked value holds back its own row alone", () => {
  const [url, key] = rowsOf([PLAIN, LOCKED]);
  assert.ok(url && key);
  const typed = changed(newRow(), { name: "SAMPLE_TOKEN", value: "made-up" });
  assert.ok(isNewSecret(typed));
  assert.ok(!isNewSecret(key));
  assert.deepEqual(savedBy([url, key, typed], { encrypts: false }), [PLAIN, LOCKED]);
  const again = changed(key, { value: "made-up" });
  assert.deepEqual(savedBy([again], { encrypts: false }), [LOCKED]);
  const open = changed(typed, { sensitive: false });
  assert.deepEqual(savedBy([open], { encrypts: false }), [
    { name: "SAMPLE_TOKEN", sensitive: false, value: "made-up" },
  ]);
});

void test("only a row with a saved locked value has one to lose", () => {
  const [url, key] = rowsOf([PLAIN, LOCKED]);
  assert.ok(url && key);
  assert.deepEqual([url, key, newRow()].map(hasSavedSecret), [false, true, false]);
  // Neither a new value nor a new name typed over it takes the saved one away.
  assert.ok(hasSavedSecret(changed(key, { value: "made-up" })));
  const typed = changed(newRow(), { name: "SAMPLE_TOKEN", value: "made-up" });
  assert.ok(kept([typed], toSave([typed])).every(hasSavedSecret));
});

void test("a locked value is sent once, and leaves the page once it is saved", () => {
  const typed = changed(newRow(), { name: "SAMPLE_KEY", value: "made-up" });
  const sent = toSave([typed]);
  assert.ok(!holds([typed], [LOCKED]));
  const [saved] = kept([typed], sent);
  assert.ok(saved);
  assert.ok(!JSON.stringify(saved).includes("made-up"));
  assert.ok(isShut(saved));
  assert.ok(holds([saved], [LOCKED]));
  assert.deepEqual(savedBy([saved]), [LOCKED]);
  assert.equal(savedBy([changed(saved, { value: "next" })])[0]?.value, "next");
});

void test("a saved locked value stays with its row until the person leaves the row", () => {
  const typed = changed(newRow(), { name: "SAMPLE_KEY", value: "made-up" });
  const [open] = kept([typed], toSave([typed]), typed.id);
  assert.ok(open);
  assert.ok(!isShut(open));
  assert.ok(holds([open], [LOCKED]));
  // So it can still be renamed or unlocked, each of which saves the value anew.
  assert.deepEqual(savedBy([changed(open, { name: "SAMPLE_NEW" })]), [
    { name: "SAMPLE_NEW", sensitive: true, value: "made-up" },
  ]);
  assert.deepEqual(savedBy([changed(open, { sensitive: false })]), [
    { name: "SAMPLE_KEY", sensitive: false, value: "made-up" },
  ]);
  const [gone] = leftRow([open], open.id);
  assert.ok(gone && isShut(gone));
  assert.ok(!JSON.stringify(gone).includes("made-up"));
  // One that is not saved, or that the person is still in, keeps what was typed.
  assert.deepEqual(leftRow([typed], typed.id), [typed]);
  assert.deepEqual(leftRow([open], "another"), [open]);
});

void test("a saved variable stays until it is removed, whatever is cleared in its row", () => {
  const [key] = rowsOf([LOCKED]);
  assert.ok(key);
  // Typed and not kept, then cleared, the row is as it was: its value is saved.
  const typed = changed(key, { value: "made-up" });
  const cleared = changed(typed, { value: "" });
  assert.ok(isShut(cleared));
  assert.deepEqual(savedBy([cleared]), [LOCKED]);
  assert.ok(
    isShut(
      changed(changed(changed(typed, { sensitive: false }), { value: "" }), { sensitive: true }),
    ),
  );
  for (const patch of [{ sensitive: false }, { name: "SAMPLE_NEW" }, { name: "" }]) {
    const row = changed(changed(typed, patch), { value: "" });
    assert.deepEqual(savedBy([row]), [LOCKED], JSON.stringify(patch));
    assert.ok(waitsForValue(row) || issueOf(row, [row]) === "name", JSON.stringify(patch));
  }
});

void test("what is changed while a locked value is being saved is still to be sent", () => {
  const typed = changed(newRow(), { name: "SAMPLE_KEY", value: "made-up" });
  const sent = toSave([typed]);
  for (const patch of [{ value: "made-up two" }, { name: "SAMPLE_TOKEN" }, { sensitive: false }]) {
    const newer = changed(typed, patch);
    assert.deepEqual(savedBy(kept([newer], sent)), savedBy([newer]));
  }
});

void test("two lists are the same by what the settings say of them", () => {
  assert.ok(sameVariables([PLAIN, LOCKED], [PLAIN, LOCKED]));
  assert.ok(!sameVariables([PLAIN], [{ ...PLAIN, value: "https://two.example" }]));
  assert.ok(!sameVariables([PLAIN], []));
});

type Patches = readonly Parameters<typeof changed>[1][];

/** What is typed into the rows of FIRST, SECOND and THIRD, and into rows added under them. */
interface Case {
  readonly what: string;
  readonly typed: readonly Patches[];
  readonly added?: readonly Patches[];
  readonly place?: Parameters<typeof savedBy>[1];
  /** Each name it leaves with its new value, or with null where the saved value stays. */
  readonly saves: readonly (readonly [string, string | null])[];
  readonly issues: readonly (string | undefined)[];
}
const STAY = [
  ["FIRST", null],
  ["SECOND", null],
  ["THIRD", null],
] as const;
const to = (name: string, value = "typed") => [{ value }, { name }];

const CASES: readonly Case[] = [
  {
    what: "a swap of two names",
    typed: [to("SECOND", "one"), to("FIRST", "two")],
    saves: [
      ["SECOND", "one"],
      ["FIRST", "two"],
      ["THIRD", null],
    ],
    issues: [],
  },
  { what: "half a swap", typed: [to("SECOND")], saves: STAY, issues: ["twice"] },
  {
    what: "a chain of three",
    typed: [to("SECOND", "one"), to("THIRD", "two"), to("FOURTH", "three")],
    saves: [
      ["SECOND", "one"],
      ["THIRD", "two"],
      ["FOURTH", "three"],
    ],
    issues: [],
  },
  {
    what: "a chain of three whose end is wrong",
    typed: [to("SECOND"), to("THIRD"), to("1-SAMPLE")],
    saves: STAY,
    issues: ["taken", "taken", "name"],
  },
  {
    what: "one new name for two rows",
    typed: [to("FOURTH", "one"), to("FOURTH", "two")],
    saves: [
      ["FOURTH", "one"],
      ["SECOND", null],
      ["THIRD", null],
    ],
    issues: [undefined, "twice"],
  },
  {
    what: "a new name whose save failed, and then a wrong one",
    typed: [[...to("FOURTH"), { name: "1-SAMPLE" }]],
    added: [to("FIRST")],
    saves: STAY,
    issues: ["name", undefined, undefined, "taken"],
  },
  {
    what: "on Windows, a new row in another spelling of a name that is still saved",
    typed: [to("1-SAMPLE")],
    added: [to("first")],
    place: { platform: "win32" },
    saves: STAY,
    issues: ["name", undefined, undefined, "taken"],
  },
  {
    what: "on Windows, a row renamed to another spelling of a saved name",
    typed: [[], [], to("Second")],
    place: { platform: "win32" },
    saves: STAY,
    issues: [undefined, undefined, "twice"],
  },
  {
    what: "elsewhere, two spellings, which are two names",
    typed: [[], [], to("Second", "three")],
    place: { platform: "linux" },
    saves: [
      ["FIRST", null],
      ["SECOND", null],
      ["Second", "three"],
    ],
    issues: [],
  },
];
/** What only a locked variable can wait for: its value, or something that encrypts it. */
const LOCKED_CASES: readonly Case[] = [
  {
    what: "a cleared value under a new name",
    typed: [[...to("FOURTH"), { value: "" }]],
    added: [to("FIRST")],
    saves: STAY,
    issues: [undefined, undefined, undefined, "taken"],
  },
  {
    what: "a new name where nothing encrypts the value",
    typed: [to("FOURTH"), [{ value: "typed" }, { sensitive: false }, { name: "FIRST" }]],
    place: { encrypts: false },
    saves: STAY,
    issues: [undefined, "taken"],
  },
];

const typedInto = (row: VariableRow, patches: Patches = []) => patches.reduce(changed, row);

for (const one of [...CASES, ...LOCKED_CASES])
  void test(`locked: ${one.what}`, () => {
    const saved = STAY.map(([name]) => ({ name, sensitive: true }));
    const rows = [
      ...rowsOf(saved).map((row, index) => typedInto(row, one.typed[index])),
      ...(one.added ?? []).map((patches) => typedInto(newRow(), patches)),
    ];
    const expected = one.saves.map(([name, value]) => ({
      name,
      sensitive: true,
      ...(value === null ? {} : { value }),
    }));
    assert.deepEqual(savedBy(rows, one.place), expected);
    const issues = issuesOf(rows, one.place);
    assert.deepEqual(
      rows.map(({ id }) => issues.get(id)),
      rows.map((_, index) => one.issues[index]),
    );
  });

void test("variables whose removal was not kept are back in their places", () => {
  const rows = rowsOf([PLAIN, LOCKED, { ...PLAIN, name: "THIRD" }]);
  const ids = rows.map(({ id }) => id);
  const first = removed(rows, ids[0] ?? "");
  const second = removed(rows.slice(1), ids[1] ?? "");
  assert.deepEqual(putBack(rows.slice(2), [...first, ...second]), rows);
  assert.deepEqual(removed(rows, "none"), []);
  const blank = newRow();
  assert.deepEqual(stillSaved(removed([blank], blank.id), []), [], "nothing was saved for it");
});

void test("a locked value goes from its row as the row does, once it is saved", () => {
  const [row] = rowsOf([LOCKED]);
  assert.ok(row !== undefined);
  const typed = changed(row, { value: "made-up-secret" });
  const sent = toSave([typed]);
  // Still on its way as the row goes, and saved after.
  const [gone] = stillSaved(removed([typed], row.id), sent);
  assert.deepEqual([gone?.row.value, gone?.row.savedAs], ["", LOCKED.name]);
  // Saved while the focus was in the row, which kept it.
  const inside = kept([typed], sent, row.id);
  assert.equal(inside[0]?.value, "made-up-secret");
  assert.deepEqual(putBack([], removed(inside, row.id)), [row]);
  // Not under a name that can't be saved either, which the person gave it after.
  const renamed = inside.map((one) => changed(one, { name: "BAD-NAME" }));
  assert.deepEqual(putBack([], removed(renamed, row.id)), [row]);
});

void test("a removed row nothing was saved for stays gone, and none comes back twice", () => {
  const typed = changed(newRow(), { name: "SAMPLE_KEY", value: "made-up-secret" });
  assert.deepEqual(putBack([], removed([typed], typed.id)), []);
  const rows = rowsOf([PLAIN]);
  const gone = removed(rows, rows[0]?.id ?? "");
  assert.deepEqual(putBack([], [...gone, ...gone]), rows);
});

void test("a later save without the variable takes it out, though its own removal failed", () => {
  const rows = rowsOf([LOCKED, PLAIN]);
  const gone = removed(rows, rows[0]?.id ?? "");
  assert.equal(gone.length, 1);
  assert.deepEqual(stillSaved(gone, toSave(rows.slice(1))), []);
});
