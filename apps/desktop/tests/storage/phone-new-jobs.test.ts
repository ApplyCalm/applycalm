// What a connected phone hears of new jobs in the person's searches (ARCHITECTURE §8), over a real
// socket. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { paired, withPhones } from "./phone-desk.ts";

void test("a phone hears of new jobs with what waits, and once for each change of a search", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const { turns, access } = desk;
    const fresh = [{ search: "2", name: "Maps, Berlin", count: 5, lookedAt: null }];
    turns.newJobs = { at: 1, fresh };
    access.looksChanged();
    assert.deepEqual(await phone.next(), {
      type: "needsYou",
      waiting: [],
      newJobs: { at: 1, fresh },
    });
    // Nothing is new since, so the phone is told nothing. What it hears next is the news after it.
    const before = turns.newJobsRead;
    access.looksChanged();
    while (turns.newJobsRead === before) await new Promise((next) => setImmediate(next));
    turns.newJobs = { at: 2, fresh: [] };
    access.looksChanged();
    assert.deepEqual(await phone.next(), {
      type: "needsYou",
      waiting: [],
      newJobs: { at: 2, fresh: [] },
    });
  }));
