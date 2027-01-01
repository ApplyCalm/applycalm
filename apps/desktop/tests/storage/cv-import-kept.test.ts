// The CV import the main process keeps while the person is on another page (ARCHITECTURE §7, step
// 1): what the page finds as it comes back, what ends the import and where a Save leads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addEntry, listEntries } from "@applycalm/core/profile";
import type { KeptImport } from "../../src/main/cv-import-kept.ts";
import { CliFailure } from "@applycalm/harness-bridge/cli/provider";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import {
  BYTES,
  FILE,
  HELP,
  LIMIT,
  SAVE,
  SETTINGS,
  finds,
  importOn,
  reviewIn,
  working,
} from "./kept-import.ts";

/** The import as the page reads it, but for its number and the Save before it. */
async function stateOf(kept: KeptImport) {
  const { id: _, saved: __, ...state } = await kept.open(null);
  return state;
}
const NONE = {
  files: [],
  phase: { kind: "files" },
  opening: false,
  stopping: false,
  late: [],
} as const;

void test("a draft that this version could not read goes as an import begins", LIMIT, async () => {
  const kept: unknown[] = [];
  const draft = { keep: (one: unknown) => void kept.push(one), safe: () => true };
  const { add } = importOn(finds, SETTINGS, draft);
  assert.deepEqual(kept, [], "Nothing goes before the person does something");
  await add();
  assert.deepEqual([...new Set(kept)], [undefined]);
});

void test(
  "a run goes on while the page is away, and coming back shows it, then its review",
  LIMIT,
  async () => {
    const { kept, heard, add } = importOn(finds);
    assert.deepEqual(await stateOf(kept), NONE);
    assert.equal(kept.status(), null);
    await add();
    const pressed = new Date().toISOString();
    const finding = kept.find();
    // The page is opened again as the run works.
    const reading = await kept.open(null);
    assert.ok(reading.phase.kind === "reading" && reading.phase.since >= pressed);
    assert.equal(reading.files.length, 1);
    // Another visit still says since when.
    assert.deepEqual((await kept.open(null)).phase, reading.phase);
    assert.equal(kept.status(), "reading");
    assert.equal((await finding).kind, "found");
    assert.equal(kept.status(), "waits");
    assert.deepEqual(heard.slice(-2), ["reading", "waits"]);
    const { review, saveFailed } = reviewIn(await kept.open(null));
    assert.deepEqual([review.cvs[0]?.name, saveFailed], ["Support", false]);
  },
);

void test(
  "the review keeps every change, and one of a review that ended changes nothing",
  LIMIT,
  async () => {
    const { kept, add } = importOn(finds);
    await add();
    await kept.find();
    const { id } = reviewIn(await kept.open(null));
    kept.keep({ review: id, field: "cv-0-name", value: "Help desk" });
    kept.keep({ review: id, field: "keep-help", value: "" });
    const changed = { "cv-0-name": "Help desk", "keep-help": "" };
    assert.deepEqual(reviewIn(await kept.open(null)).values, changed);
    await kept.find();
    kept.keep({ review: id, field: "cv-0-name", value: "Late" });
    const next = reviewIn(await kept.open(null));
    assert.deepEqual(next.values, {});
    assert.notEqual(next.id, id);
  },
);

void test("the review leaves out what My profile came to hold since", LIMIT, async () => {
  const { kept, add, workspace } = importOn(finds);
  await add();
  await kept.find();
  const { bullets, skills, org, title, startDate, endDate, type } = HELP;
  await workspace(
    addEntry({
      type,
      org,
      title,
      startDate,
      endDate,
      bullets,
      skills,
      useInCvs: true,
      roleId: null,
    }),
  );
  assert.deepEqual(reviewIn(await kept.open(null)).review.groups, []);
  assert.equal((await kept.save({ ...SAVE, keep: [] })).kind, "saved");
});

void test(
  "a failure waits with its step and the tool that ran, until a new file or Start over",
  LIMIT,
  async () => {
    const fails = new CliFailure({ provider: "claude", step: "startup" });
    const claude = { ...SETTINGS, cliModel: "claude/opus" };
    const { kept, add } = importOn(() => fakeHarness([], { fails }), claude);
    await add();
    await kept.find();
    const result = { kind: "refused", reason: "cliFailed", step: "startup" };
    const answered = { kind: "answered", result, ran: { cli: "claude" } };
    assert.deepEqual((await kept.open(null)).phase, answered);
    assert.equal(kept.status(), "waits");
    await add("second.pdf");
    const next = await kept.open(null);
    assert.deepEqual([next.phase, next.files.length], [{ kind: "files" }, 2]);
    await kept.find();
    kept.startOver("files");
    assert.deepEqual(await stateOf(kept), NONE);
    assert.equal(kept.status(), null);
  },
);

void test("the review keeps no field it does not have", LIMIT, async () => {
  const { kept, add } = importOn(finds);
  await add();
  await kept.find();
  const { id: review } = reviewIn(await kept.open(null));
  for (const field of ["cv-1-name", "keep-elsewhere", "entry-elsewhere-text", "full-name"])
    kept.keep({ review, field, value: "x" });
  kept.keep({ review, field: "entry-help-text", value: "Wrote help pages." });
  assert.deepEqual(reviewIn(await kept.open(null)).values, {
    "entry-help-text": "Wrote help pages.",
  });
});

void test("Start over during a Save waits for the person's next press", LIMIT, async () => {
  const { kept, add, hold } = importOn(finds);
  await kept.open(7);
  await add();
  await kept.find();
  const writes = Promise.withResolvers<void>();
  hold.until = writes.promise;
  const saving = kept.save({ ...SAVE, keep: ["elsewhere"] });
  // Another visit to the page holds its fields too.
  assert.equal(reviewIn(await kept.open(7)).saving, true);
  kept.startOver("review");
  kept.startOver("files");
  writes.resolve();
  assert.equal((await saving).kind, "refused");
  const { saveFailed, saving: held } = reviewIn(await kept.open(null));
  assert.deepEqual([saveFailed, held], [true, false]);
  kept.startOver("review");
  assert.equal(kept.status(), null);
  // A second Enter on the same button means the review, which is gone, and leaves its files.
  kept.startOver("review");
  assert.equal((await kept.open(null)).files.length, 1);
});

void test("a Stop that comes once the review is there leaves the review", LIMIT, async () => {
  const { kept, add } = importOn(finds);
  await add();
  await kept.find();
  const { id: review } = reviewIn(await kept.open(null));
  kept.keep({ review, field: "cv-0-name", value: "Help desk" });
  kept.stop();
  assert.deepEqual(reviewIn(await kept.open(null)).values, { "cv-0-name": "Help desk" });
  assert.equal((await kept.save(SAVE)).kind, "saved");
});

void test("an error of the app's own waits as a failure, and rises", LIMIT, async () => {
  const { kept, add } = importOn(() => fakeHarness([], { fails: new Error("made up") }));
  await add();
  await assert.rejects(kept.find());
  assert.deepEqual((await kept.open(null)).phase, { kind: "failed" });
});

void test("Stop and Start over end the run at work, which then brings nothing", LIMIT, async () => {
  for (const end of ["stop", "startOver"] as const) {
    const { harness, atWork } = working();
    const { kept, add } = importOn(harness);
    await add();
    const finding = kept.find();
    await atWork;
    if (end === "stop") kept.stop();
    else kept.startOver("files");
    assert.deepEqual(await finding, { kind: "cancelled" });
    const { files, phase } = await kept.open(null);
    assert.deepEqual([files.length, phase], [end === "stop" ? 1 : 0, { kind: "files" }]);
  }
});

void test("Start over in the review brings back its files, to be read again", LIMIT, async () => {
  const { kept, add } = importOn(finds);
  await kept.open(7);
  await add();
  await kept.find();
  kept.startOver("review");
  const { files, phase } = await kept.open(null);
  assert.deepEqual([files.length, phase], [1, { kind: "files" }]);
  assert.equal((await kept.find()).kind, "found");
  const saved = await kept.save(SAVE);
  assert.equal(saved.kind === "saved" && saved.application, 7);
});

void test("the page hears that files are being opened, and that they are", LIMIT, async () => {
  const { kept, heard } = importOn(finds);
  const held = Promise.withResolvers<void>();
  const adding = kept.change(async (files) => {
    await held.promise;
    return files.add([{ name: FILE, bytes: BYTES }]);
  });
  assert.equal(heard.length, 1);
  assert.equal((await kept.open(null)).opening, true);
  // The files of an import set aside are no longer waited for.
  kept.startOver("files");
  assert.equal((await kept.open(null)).opening, false);
  held.resolve();
  await adding;
  assert.deepEqual(await stateOf(kept), NONE);
});

void test("Read my CVs waits for files that are still being read", LIMIT, async () => {
  const { kept } = importOn(finds);
  const held = Promise.withResolvers<void>();
  const adding = kept.change(async (files) => {
    await held.promise;
    return files.add([{ name: FILE, bytes: BYTES }]);
  });
  const finding = kept.find();
  held.resolve();
  await adding;
  assert.equal((await finding).kind, "found");
  assert.equal(kept.status(), "waits");
});

void test(
  "a Save that fails keeps the review and says so, and a Save that works ends the import",
  LIMIT,
  async () => {
    const { kept, add, workspace } = importOn(finds);
    await add();
    await kept.find();
    assert.deepEqual(await kept.save({ ...SAVE, keep: ["elsewhere"] }), { kind: "refused" });
    assert.equal(reviewIn(await kept.open(null)).saveFailed, true);
    // A second press while the first one saves joins it, so the CV is saved once.
    const [first, second] = await Promise.all([kept.save(SAVE), kept.save(SAVE)]);
    assert.deepEqual(first, { kind: "saved", cvs: [1], leftOut: [] });
    assert.deepEqual(second, first);
    assert.equal((await workspace(listEntries)).length, 1);
    assert.deepEqual(await stateOf(kept), NONE);
    assert.equal(kept.status(), null);
  },
);

void test(
  "a Save leads back to the application that waited, while it is at work",
  LIMIT,
  async () => {
    for (const [opens, gone, application] of [
      [[7], [], 7],
      // The person looks at the import from the sidebar before they save.
      [[7, null], [], 7],
      [[7], [7], undefined],
      [[null], [], undefined],
    ] as const) {
      const made = importOn(finds);
      await made.kept.open(opens[0]);
      await made.add();
      for (const from of opens) await made.kept.open(from);
      await made.kept.find();
      for (const id of gone) made.gone.add(id);
      const saved = await made.kept.save(SAVE);
      assert.equal(saved.kind === "saved" ? saved.application : "not saved", application);
    }
  },
);

void test(
  "a Save leads back to the search the CV was added from, also by another door",
  LIMIT,
  async () => {
    for (const [opens, back] of [
      [[{ find: 12 }], { find: 12 }],
      [[{ find: 12 }, null], { find: 12 }],
      [[{ find: null }], { find: null }],
      // The person asked for the CV from the application last.
      [[{ find: 12 }, 7], { application: 7 }],
      [[7, { find: 12 }], { find: 12 }],
    ] as const) {
      const made = importOn(finds);
      await made.kept.open(opens[0]);
      await made.add();
      for (const from of opens) await made.kept.open(from);
      await made.kept.find();
      const saved = await made.kept.save(SAVE);
      assert.deepEqual(saved, { kind: "saved", cvs: [1], leftOut: [], ...back });
    }
  },
);

void test(
  "an import opened for itself, with nothing under way, forgets the application",
  LIMIT,
  async () => {
    const { kept, add } = importOn(finds);
    await kept.open(7);
    await kept.open(null);
    await add();
    await kept.find();
    assert.deepEqual(await kept.save(SAVE), { kind: "saved", cvs: [1], leftOut: [] });
  },
);

void test("a first file still being opened keeps the application that waits", LIMIT, async () => {
  const { kept } = importOn(finds);
  const held = Promise.withResolvers<void>();
  await kept.open(7);
  const adding = kept.change(async (files) => {
    await held.promise;
    return files.add([{ name: FILE, bytes: BYTES }]);
  });
  // The person looks at the import from the sidebar meanwhile.
  await kept.open(null);
  held.resolve();
  await adding;
  await kept.find();
  const saved = await kept.save(SAVE);
  assert.equal(saved.kind === "saved" && saved.application, 7);
});

void test("a Save names each file that became no CV, once", LIMIT, async () => {
  const { kept, add } = importOn(finds);
  await add();
  const notes = new TextEncoder().encode("Made-up notes");
  for (const name of ["notes.pages", "notes.pages", FILE])
    await kept.change((files) => files.add([{ name, bytes: notes }]));
  await kept.find();
  assert.deepEqual(await kept.save(SAVE), { kind: "saved", cvs: [1], leftOut: ["notes.pages"] });
});
