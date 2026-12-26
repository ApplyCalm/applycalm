// The two versions of one CV as the page compares them, and the one the person keeps
// (docs/T3_FEATURES.md, row 36). Made-up data only.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { comparison } from "@applycalm/core/compare-cvs";
import { forkApplication } from "@applycalm/core/forks";
import { listEntries, updateEntry } from "@applycalm/core/profile";
import { waitingTailoring } from "@applycalm/core/tailor";
import { askForChanges, keepSwitches } from "@applycalm/core/tailor-ask";
import { Schema } from "effect";
import { saveApproval, toApprove } from "../../src/main/cv-approval.ts";
import { cvPair, keepCv } from "../../src/main/cv-versions.ts";
import { familyView } from "../../src/main/family-view.ts";
import { changesOn, versionCard } from "../../src/renderer/workspace/version-card.ts";
import { FamilySchema } from "../../src/shared/forks.ts";
import { type CvVersion, type KeepCvAsk, parseCvPair } from "../../src/shared/two-models.ts";
import { phoneViewOf, viewOf } from "./phone-view.ts";
import { made, offered, type Offered, tailors } from "./two-models-setup.ts";

const sample = new URL("../../../../packages/resume-engine/tests/fixtures/cv.pdf", import.meta.url);
const ONE = "Answers growers by post.";
const TWO = "Answers growers by phone.";

/** Both versions made, each by its model. */
async function versions(name: string, one = ONE, two = TWO) {
  const at = await offered(name);
  await at.press();
  const fork = await made(at);
  await tailors(at, at.id, "gpt-made-up", one);
  await tailors(at, fork, "sample", two);
  return { ...at, fork };
}

const read = async ({ services }: Offered, id: number) => {
  const pair = parseCvPair(await cvPair(services, id));
  assert.ok(pair);
  const { first, fork } = pair;
  return { ...pair, revisions: { first: first.revision, fork: fork.revision } };
};
/** The person's press that keeps a version, with no change turned off unless `ask` says so. */
const keep = ({ services }: Offered, ask: Omit<KeepCvAsk, "off"> & Partial<KeepCvAsk>) =>
  keepCv(services, { off: [], ...ask });
const compare = async ({ workspace }: Offered, id: number) =>
  Schema.decodeUnknownSync(FamilySchema)(await workspace(familyView(id, () => false))).compare;
const summary = async ({ workspace }: Offered, id: number) => {
  const [patch] = (await workspace(waitingTailoring(id)))?.patches ?? [];
  return patch && "text" in patch ? patch.text : undefined;
};
const linesOf = ({ card }: CvVersion) =>
  card.sections.flatMap(({ lines }) => lines.map(({ text }) => text));

/** The agent's answer `text` to a comment of the person's, as one they sent from a phone. */
async function revised(at: Offered, id: number, text: string) {
  const comments = [{ index: 0, line: ONE, text: "Say it another way" }];
  await at.workspace(askForChanges(id, { comments, dropped: [] }));
  await tailors(at, id, "sample", text);
}

async function approve({ workspace, folder, services }: Offered, id: number, kept: number[]) {
  const { messages } = services.files;
  const approval = await workspace(toApprove(id, kept, messages));
  await workspace(saveApproval(folder, messages, approval, await readFile(sample)));
}

for (const which of ["first", "fork"] as const)
  void test(`a version made since the person read the two is never kept unread, on the side of the ${which}`, async () => {
    const at = await versions(`versions-unread-${which}`);
    const shown = await read(at, at.id);
    const later = "Answers growers in person.";
    await revised(at, which === "first" ? at.id : at.fork, later);
    const ask = { application: String(at.id), revisions: shown.revisions };
    const before = await summary(at, at.id);
    for (const kept of ["first", "fork"] as const)
      assert.equal(await keep(at, { ...ask, kept }), "changed");
    assert.equal(await summary(at, at.id), before);
    assert.equal((await at.workspace(comparison(at.id)))?.kept, undefined);
    const again = await read(at, at.id);
    assert.ok(linesOf(again[which]).includes(later));
    const { revisions } = again;
    assert.equal(await keep(at, { ...ask, revisions, kept: which }), "kept");
    assert.equal(await summary(at, at.id), later);
  });

void test("a change to the profile that the CVs print makes both another read", async () => {
  const at = await versions("versions-profile");
  const { revisions } = await read(at, at.id);
  const [entry] = await at.workspace(listEntries);
  assert.ok(entry);
  await at.workspace(updateEntry(entry.id, { ...entry, title: "Lead of growers' support" }));
  const ask = { application: String(at.id), kept: "first", revisions } as const;
  assert.equal(await keep(at, ask), "changed");
});

void test("the copy's version stays where it is while the first one works or takes none", async () => {
  const at = await versions("versions-refused");
  const { revisions } = await read(at, at.fork);
  const ask = { application: String(at.fork), revisions };
  at.working.add(at.id);
  assert.equal((await read(at, at.fork)).refused, "working");
  assert.equal(await keep(at, { ...ask, kept: "fork" }), "refused");
  assert.equal(await summary(at, at.id), ONE);
  at.told.length = 0;
  assert.equal(await keep(at, { ...ask, kept: "first" }), "kept");
  assert.deepEqual(at.told, [at.id, at.fork]);
});

void test("an approved version is shown as the person approved it, with what they left out", async () => {
  const at = await versions("versions-approved");
  const waiting = await read(at, at.id);
  assert.equal(waiting.first.kept, undefined);
  await approve(at, at.id, []);
  const [entry] = await at.workspace(listEntries);
  assert.ok(entry);
  await at.workspace(updateEntry(entry.id, { ...entry, title: "Lead of growers' support" }));
  const { first, fork, revisions } = await read(at, at.id);
  assert.deepEqual(first.kept, []);
  assert.deepEqual(first.card, waiting.first.card);
  assert.notDeepEqual(fork.card, waiting.fork.card);
  const ask = { application: String(at.id), kept: "first" } as const;
  assert.equal(await keep(at, { ...ask, revisions: waiting.revisions }), "changed");
  assert.equal(await keep(at, { ...ask, revisions }), "kept");
});

void test("the copy's version is named by its model wherever it stands, also once a change is off", async () => {
  const at = await versions("versions-writer");
  const { revisions } = await read(at, at.id);
  const ask = { application: String(at.id), kept: "fork", revisions } as const;
  assert.equal(await keep(at, ask), "kept");
  // The row that says where the changes came from is enough here, and the copy says it was kept.
  assert.equal(await compare(at, at.id), undefined);
  const kept = String(at.fork);
  assert.deepEqual(await compare(at, at.fork), { with: String(at.id), state: "same", kept });
  await approve(at, at.id, []);
  await revised(at, at.fork, "Answers growers in person.");
  assert.deepEqual(await compare(at, at.id), { with: kept, state: "ready", kept });
  const { first, fork } = await read(at, at.id);
  assert.deepEqual([first.agent?.model, fork.agent?.model], ["sample", "sample"]);
  assert.ok(linesOf(first).includes(TWO));
});

void test("each card says which version was kept, and that two models made the same one", async () => {
  const at = await versions("versions-kept");
  const { revisions } = await read(at, at.id);
  assert.deepEqual(await compare(at, at.id), { with: String(at.fork), state: "ready" });
  await keep(at, { application: String(at.id), kept: "first", revisions });
  const kept = String(at.id);
  assert.deepEqual(await compare(at, at.id), { with: String(at.fork), state: "ready", kept });
  assert.deepEqual(await compare(at, at.fork), { with: String(at.id), state: "ready", kept });
  const same = await versions("versions-same", ONE, ONE);
  assert.deepEqual(await compare(same, same.id), { with: String(same.fork), state: "same" });
  assert.deepEqual(await compare(same, same.fork), { with: String(same.id), state: "same" });
  assert.equal(await cvPair(same.services, same.id), null);
});

void test("a copy the person makes later leaves the two of the press beside each other", async () => {
  const at = await versions("versions-third");
  const third = await at.workspace(forkApplication(at.folder, at.id));
  assert.deepEqual(await compare(at, at.id), { with: String(at.fork), state: "ready" });
  assert.equal((await read(at, at.id)).fork.id, String(at.fork));
  assert.equal(await compare(at, third), undefined);
});

void test("from another copy, the version kept is one of the two the person read", async () => {
  const at = await versions("versions-from-third");
  const third = await at.workspace(forkApplication(at.folder, at.id));
  const later = "Answers growers in person.";
  await revised(at, third, later);
  const { first, fork, revisions } = await read(at, third);
  assert.deepEqual([first.id, fork.id], [String(at.id), String(third)]);
  const ask = { application: String(third), revisions };
  assert.equal(await keep(at, { ...ask, kept: "first" }), "kept");
  // The two of the press still wait for the person's choice.
  const waits = { with: String(at.fork), state: "ready" };
  assert.deepEqual(await compare(at, at.id), waits);
  assert.equal(await keep(at, { ...ask, kept: "fork" }), "kept");
  assert.equal(await summary(at, at.id), later);
  assert.equal(await summary(at, at.fork), TWO);
});

void test("what is off in the copy stays off with its version, also once the app starts again", async () => {
  const at = await versions("versions-off");
  const { revisions } = await read(at, at.id);
  const ask = { application: String(at.id), kept: "fork", revisions, off: [0] } as const;
  assert.equal(await keep(at, ask), "kept");
  const { workspace, services } = at;
  const shown = await viewOf(workspace, at.id, {}, services.files.messages);
  // A phone's card starts from the same switches.
  assert.deepEqual((await phoneViewOf(workspace, shown)).cvChanges?.off, [0]);
  // Another version of the copy's CV, so the two are there to compare again.
  await revised(at, at.fork, "Answers growers in person.");
  // Its one change is on or off.
  const onIn = async () => {
    const { first } = await read(at, at.id);
    // With no switch moved since the start, as the page then has it.
    return changesOn(versionCard(first, new Map(), "en"));
  };
  assert.equal(await onIn(), 0);
  await at.workspace(keepSwitches(at.id, []));
  assert.equal(await onIn(), 1);
});

void test("two equal versions are compared once one is approved, as the profile may change since", async () => {
  const at = await versions("versions-equal-approved", ONE, ONE);
  await approve(at, at.fork, [0]);
  const [entry] = await at.workspace(listEntries);
  assert.ok(entry);
  await at.workspace(updateEntry(entry.id, { ...entry, title: "Lead of growers' support" }));
  assert.deepEqual(await compare(at, at.id), { with: String(at.fork), state: "ready" });
  const { first, fork } = await read(at, at.id);
  assert.notDeepEqual(first.card, fork.card);
});
