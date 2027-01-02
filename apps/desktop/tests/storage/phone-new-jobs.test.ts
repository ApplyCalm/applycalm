// What a connected phone hears of new jobs in the person's searches and of the import of a CV
// (ARCHITECTURE §8), over a real socket. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { paired, withPhones } from "./phone-desk.ts";

void test("a phone hears of new jobs with what waits, and once for each change of a search", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const { turns, access } = desk;
    const fresh = [{ search: "2", name: "Maps, Berlin", count: 5, lookedAt: null }];
    turns.newJobs = { at: 1, fresh };
    access.listChanged();
    assert.deepEqual(await phone.next(), {
      type: "needsYou",
      waiting: [],
      newJobs: { at: 1, fresh },
    });
    // Nothing is new since, so the phone is told nothing. What it hears next is the news after it.
    const before = turns.newJobsRead;
    access.listChanged();
    while (turns.newJobsRead === before) await new Promise((next) => setImmediate(next));
    turns.newJobs = { at: 2, fresh: [] };
    access.listChanged();
    assert.deepEqual(await phone.next(), {
      type: "needsYou",
      waiting: [],
      newJobs: { at: 2, fresh: [] },
    });
  }));

void test("a phone hears how far the import of a CV is, and that it is over", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const { turns, access } = desk;
    const states = [
      { at: 1, kind: "file", file: "Rana.pdf" },
      { at: 2, kind: "reading", file: "Rana.pdf" },
      { at: 3, kind: "other" },
    ] as const;
    for (const cvImport of states) {
      turns.cvImport = cvImport;
      access.listChanged();
      assert.deepEqual(await phone.next(), { type: "needsYou", waiting: [], cvImport });
    }
    turns.cvImport = undefined;
    access.listChanged();
    assert.deepEqual(await phone.next(), { type: "needsYou", waiting: [] });
  }));
