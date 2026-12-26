// The two versions of one CV as the page compares them, and the one the person keeps
// (docs/T3_FEATURES.md, row 36). Made-up data only.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { comparison } from "@applycalm/core/compare-cvs";
import { forkApplication } from "@applycalm/core/forks";
import { listEntries, updateEntry } from "@applycalm/core/profile";
import { waitingTailoring } from "@applycalm/core/tailor";
import { askForChanges } from "@applycalm/core/tailor-ask";
import { Schema } from "effect";
import { saveApproval, toApprove } from "../../src/main/cv-approval.ts";
import { cvPair, keepCv } from "../../src/main/cv-versions.ts";
import { familyView } from "../../src/main/family-view.ts";
import { FamilySchema } from "../../src/shared/forks.ts";
import { type CvVersion, parseCvPair } from "../../src/shared/two-models.ts";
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
      assert.equal(await keepCv(at.services, { ...ask, kept }), "changed");
    assert.equal(await summary(at, at.id), before);
    assert.equal((await at.workspace(comparison(at.id)))?.kept, undefined);
    const again = await read(at, at.id);
    assert.ok(linesOf(again[which]).includes(later));
    const { revisions } = again;
    assert.equal(await keepCv(at.services, { ...ask, revisions, kept: which }), "kept");
    assert.equal(await summary(at, at.id), later);
  });

void test("a change to the profile that the CVs print makes both another read", async () => {
  const at = await versions("versions-profile");
  const { revisions } = await read(at, at.id);
  const [entry] = await at.workspace(listEntries);
  assert.ok(entry);
  await at.workspace(updateEntry(entry.id, { ...entry, title: "Lead of growers' support" }));
  const ask = { application: String(at.id), kept: "first", revisions } as const;
  assert.equal(await keepCv(at.services, ask), "changed");
});

void test("the copy's version stays where it is while the first one works or takes none", async () => {
  const at = await versions("versions-refused");
  const { revisions } = await read(at, at.fork);
  const ask = { application: String(at.fork), revisions };
  at.working.add(at.id);
  assert.equal((await read(at, at.fork)).refused, "working");
  assert.equal(await keepCv(at.services, { ...ask, kept: "fork" }), "refused");
  assert.equal(await summary(at, at.id), ONE);
  at.told.length = 0;
  assert.equal(await keepCv(at.services, { ...ask, kept: "first" }), "kept");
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
  assert.equal(await keepCv(at.services, { ...ask, revisions: waiting.revisions }), "changed");
  assert.equal(await keepCv(at.services, { ...ask, revisions }), "kept");
});

void test("the copy's version is named by its model wherever it stands, also once a change is off", async () => {
  const at = await versions("versions-writer");
  const { revisions } = await read(at, at.id);
  const ask = { application: String(at.id), kept: "fork", revisions } as const;
  assert.equal(await keepCv(at.services, ask), "kept");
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
  await keepCv(at.services, { application: String(at.id), kept: "first", revisions });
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
