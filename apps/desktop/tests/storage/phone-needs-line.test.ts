// What a phone hears of an application that waits for its website, or for the try of another one
// on an account at its limit. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { startRun } from "@applycalm/core/runs";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { paired, withPhones } from "./phone-desk.ts";
import { OWN } from "./stand-in-setup.ts";

const named = (application: number) => ({
  application: String(application),
  company: "Orchard Lane",
  role: "Support Engineer",
});

void test("one that waits for its website is told as a turn, with the one at work there", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const { workspace, data, turns } = desk;
    const works = await approvedFill(workspace, data, [ORCHARD]);
    const waits = await approvedFill(workspace, data, [ORCHARD]);
    await workspace(startRun(works, "codex"));
    const at = "2026-12-30T18:00:00.000Z";
    const agent = { ...OWN, accountName: "Work" };
    // Null stands for one with no name for a phone, as one deleted since.
    for (const [beside, site] of [
      [works, named(works)],
      [99, null],
    ] as const) {
      const entry = { why: "site", beside: String(beside), room: true, first: true } as const;
      const rests = { agent, at, told: false, trying: true } as const;
      const entries = [{ application: String(waits), ...entry, rests }];
      turns.line = { running: [String(works)], pages: 0, entries };
      desk.access.jobChanged(waits);
      await phone.next();
      const heard = await phone.next();
      assert.ok(heard.type === "needsYou");
      // A phone app from before knows no other reason than these, and reads the rest as nothing.
      const rested = { at, told: false, trying: true };
      const told = { why: "turn", room: true, first: true, site, rests: rested };
      assert.deepEqual(heard.line?.entries, [{ ...named(waits), ...told }]);
    }
  }));

void test("one that waits for a sign-in is told so, without whose account it is", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const { workspace, data, turns } = desk;
    const waits = await approvedFill(workspace, data, [ORCHARD]);
    const agent = { ...OWN, accountName: "Work" };
    const entry = { application: String(waits), why: "turn", room: true } as const;
    turns.line = {
      running: [],
      pages: 0,
      entries: [{ ...entry, rests: { agent, signedOut: true } }],
    };
    desk.access.jobChanged(waits);
    await phone.next();
    const heard = await phone.next();
    assert.ok(heard.type === "needsYou");
    const told = { why: "turn", room: true, signedOut: true };
    assert.deepEqual(heard.line?.entries, [{ ...named(waits), ...told }]);
  }));
