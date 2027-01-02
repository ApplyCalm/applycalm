// The Save of a new CV from a phone (ARCHITECTURE §8): it keeps what the phone showed, once, whoever
// else presses Save or changes something meanwhile. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addEntry } from "@applycalm/core/profile";
import { Refused } from "../../src/main/asker.ts";
import { BYTES, FILE, HELP, LIMIT } from "./kept-import.ts";
import { phoneOf, phoneOn } from "./phone-import-setup.ts";

void test("nothing is saved of a review that is another than the phone showed", LIMIT, async () => {
  const on = phoneOn();
  await on.sends();
  await on.reads();
  const shown = await on.reviewed();
  // A field changed at the computer.
  const state = await on.kept.look();
  assert.ok(state.phase.kind === "review");
  on.kept.keep({ review: state.phase.id, field: "cv-0-name", value: "Help desk" });
  assert.equal(await on.phones.save(on.saveOf(shown), on.rana), "changedSince");
  const next = await on.reviewed();
  assert.deepEqual(next.values, { "cv-0-name": "Help desk" });
  // My profile has the entry by now, so the review offers it no more.
  const { id: _id, files: _files, ...held } = HELP;
  await on.workspace(addEntry({ ...held, bullets: [], skills: [], useInCvs: true, roleId: null }));
  assert.equal(await on.phones.save(on.saveOf(next), on.rana), "changedSince");
  assert.deepEqual((await on.saved()).cvs, []);
  const still = await on.kept.look();
  assert.ok(still.phase.kind === "review" && !still.phase.saveFailed && !still.phase.saving);
  const last = await on.reviewed();
  assert.deepEqual(last.review.whole?.held, [{ org: HELP.org, title: HELP.title }]);
  assert.ok(typeof (await on.phones.save(on.saveOf(last), on.rana)) === "object");
});

void test(
  "a Save that names no CV, two of them or another file's writes nothing at all",
  LIMIT,
  async () => {
    const on = phoneOn();
    await on.sends();
    await on.reads();
    const save = on.saveOf(await on.reviewed());
    const [cv] = save.kept.cvs;
    assert.ok(cv !== undefined);
    for (const cvs of [[], [cv, { ...cv, name: "Second" }], [{ ...cv, file: "other.pdf" }]]) {
      const other = { ...save, kept: { ...save.kept, cvs } };
      await assert.rejects(on.phones.save(other, on.rana), Refused);
      assert.deepEqual(await on.saved(), { cvs: [], entries: [] });
    }
    // A Save that names what the review did not offer is no failure of the computer's own.
    const { phase } = await on.kept.look();
    assert.ok(phase.kind === "review" && !phase.saveFailed);
    assert.ok(typeof (await on.phones.save(save, on.rana)) === "object");
  },
);

void test(
  "two phones that press Save at once save it once, and the other hears that it did not",
  LIMIT,
  async () => {
    const on = phoneOn();
    const other = phoneOf(2);
    await on.sends();
    await on.reads();
    const [mine, theirs] = [await on.reviewed(), await on.reviewed(other)];
    assert.deepEqual(mine, theirs);
    const ends = await Promise.all([
      on.phones.save(on.saveOf(mine, { "cv-0-name": "Mine" }), on.rana),
      on.phones.save(on.saveOf(theirs, { "cv-0-name": "Theirs" }), other),
    ]);
    const { cvs, entries } = await on.saved();
    assert.deepEqual(
      cvs.map(({ name }) => name),
      ["Mine"],
    );
    assert.equal(entries.length, 1);
    assert.deepEqual(ends, [{ saved: String(cvs[0]?.id) }, "changedSince"]);
    assert.equal((await on.now(other)).saved?.here, false);
  },
);

void test(
  "the computer's Save beside a phone's that saves nothing keeps what its own page shows",
  LIMIT,
  async () => {
    const on = phoneOn();
    await on.sends();
    await on.reads();
    const shown = await on.reviewed();
    const state = await on.kept.look();
    assert.ok(state.phase.kind === "review");
    on.kept.keep({ review: state.phase.id, field: "cv-0-name", value: "Help desk" });
    const atComputer = on.saveOf(await on.reviewed()).kept;
    const [phones, computers] = await Promise.all([
      on.phones.save(on.saveOf(shown), on.rana),
      on.kept.save(atComputer),
    ]);
    assert.deepEqual([phones, computers.kind], ["changedSince", "saved"]);
    const { cvs } = await on.saved();
    assert.deepEqual(
      cvs.map(({ name }) => name),
      ["Help desk"],
    );
    assert.equal((await on.now()).saved?.here, false);
  },
);

void test(
  "the computer's Save beside one of a phone that is removed meanwhile keeps its own",
  LIMIT,
  async () => {
    const on = phoneOn();
    let allowed = true;
    const lost = { ...on.rana, still: () => allowed };
    await on.sends(BYTES, FILE, lost);
    await on.reads(lost);
    const shown = await on.reviewed();
    const fails = async () => {
      allowed = true;
      const phones = on.phones.save(on.saveOf(shown), lost);
      allowed = false;
      await assert.rejects(phones, Refused);
    };
    await fails();
    const { phase } = await on.kept.look();
    assert.ok(phase.kind === "review" && !phase.saveFailed && !phase.saving);
    const atComputer = on.saveOf(shown, { "cv-0-name": "Help desk" }).kept;
    const [, came] = await Promise.all([fails(), on.kept.save(atComputer)]);
    assert.equal(came.kind, "saved");
    const { cvs } = await on.saved();
    assert.deepEqual(
      cvs.map(({ name }) => name),
      ["Help desk"],
    );
  },
);

void test(
  "a review stays for the computer once its phone is removed, which saves nothing more",
  LIMIT,
  async () => {
    const on = phoneOn();
    let allowed = true;
    const lost = { ...on.rana, still: () => allowed };
    await on.sends(BYTES, FILE, lost);
    await on.reads(lost);
    const shown = await on.reviewed();
    allowed = false;
    on.phones.phonesChanged();
    assert.equal((await on.now()).now.kind, "review");
    await assert.rejects(on.phones.save(on.saveOf(shown), lost), Refused);
    assert.deepEqual(await on.saved(), { cvs: [], entries: [] });
  },
);

void test("a phone's look leaves where the computer's import leads back to", LIMIT, async () => {
  const on = phoneOn();
  await on.kept.open(12);
  await on.now();
  await on.add();
  await on.kept.find();
  const state = await on.kept.look();
  assert.ok(state.phase.kind === "review");
  const came = await on.kept.save({
    cvs: [{ file: FILE, name: "Support", title: "Support engineer" }],
    contact: {},
    keep: ["help"],
  });
  assert.ok(came.kind === "saved");
  assert.equal(came.application, 12);
});

void test(
  "a phone's Save leads the computer's page to no application and no CV built there",
  LIMIT,
  async () => {
    for (const from of [12, { build: true }] as const) {
      const on = phoneOn();
      await on.kept.open(from);
      await on.sends();
      await on.reads();
      assert.ok(
        typeof (await on.phones.save(on.saveOf(await on.reviewed()), on.rana)) === "object",
      );
      const result = (await on.kept.look()).saved?.result;
      assert.deepEqual([result?.application, result?.build], [undefined, undefined]);
    }
  },
);

void test(
  "the computer hears that a phone saved it, also where both pressed Save at once",
  LIMIT,
  async () => {
    const on = phoneOn();
    await on.sends();
    await on.reads();
    const shown = await on.reviewed();
    const [, computers] = await Promise.all([
      on.phones.save(on.saveOf(shown, { "cv-0-name": "Help desk" }), on.rana),
      on.kept.save(on.saveOf(shown).kept),
    ]);
    const { cvs } = await on.saved();
    assert.deepEqual(
      cvs.map(({ name }) => name),
      ["Help desk"],
    );
    assert.ok(computers.kind === "saved" && computers.phone === true);
    assert.equal((await on.kept.look()).saved?.result.phone, true);
  },
);
