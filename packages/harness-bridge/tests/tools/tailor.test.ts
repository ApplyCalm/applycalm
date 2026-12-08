import assert from "node:assert/strict";
import { test } from "node:test";
import type { Patch, TailorableCv } from "@applycalm/resume-engine/patches";
import { Schema } from "effect";
import { connect } from "../../src/mcp-client.ts";
import { startTailorTools, type ToolServer } from "../../src/tools/server.ts";

// Made-up data only (AGENTS.md, rule 8).
const CV: TailorableCv = {
  summary: "Support engineer who writes help pages.",
  skills: ["Writing", "SQL", "Arabic"],
  entries: [
    { id: 11, bullets: ["Answered billing questions for 2,000 shops.", "Wrote the help pages."] },
    { id: 12, bullets: ["Ran the weekly code club."] },
  ],
};
// Entry 13 is on the profile but not on this CV, which a summary may still cite.
const CITABLE: ReadonlySet<number> = new Set([11, 12, 13]);

const SUMMARY: Patch = {
  kind: "replace_summary",
  text: "Support engineer who answers billing questions and writes help pages.",
  cites: [11],
};
const SKILLS: Patch = { kind: "reorder_skills", skills: ["SQL", "Writing", "Arabic"], cites: [11] };
const BULLET: Patch = {
  kind: "rewrite_bullet",
  entry: 11,
  bullet: 0,
  text: "Answered billing questions from 2,000 shops in English and Arabic.",
  cites: [11],
};

const ADDED: Patch = {
  kind: "add_bullet",
  entry: 11,
  before: 2,
  text: "Trained four new support engineers.",
  cites: [11, 13],
};
const REMOVED: Patch = { kind: "remove_bullet", entry: 12, bullet: 0, cites: [12] };

const CallResult = Schema.Struct({
  isError: Schema.Boolean,
  structuredContent: Schema.optionalKey(Schema.Unknown),
});
const Answer = Schema.Struct({
  accepted: Schema.Array(Schema.Number),
  rejected: Schema.Array(Schema.Struct({ index: Schema.Number, reason: Schema.String })),
});
const ToolList = Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) });

/** A tool server for one tailoring of `CV`, with every list of patches it passed on. */
async function withRun(body: (server: ToolServer, received: Patch[][]) => Promise<void>) {
  const received: Patch[][] = [];
  const server = await startTailorTools({
    cv: CV,
    citable: CITABLE,
    propose: (patches) => received.push([...patches]),
  });
  try {
    await body(server, received);
  } finally {
    await server.stop();
  }
}

/** The tool's answer, or `refused` when the call did not get past its schema. */
async function propose(server: ToolServer, patches: readonly object[]) {
  const connection = await connect(server);
  const reply = await connection.call("tools/call", {
    name: "ac_resume_propose_diff",
    arguments: { patches },
  });
  if (reply.error !== undefined) return "refused";
  const result = Schema.decodeUnknownSync(CallResult)(reply.result);
  if (result.isError) return "refused";
  return Schema.decodeUnknownSync(Answer)(result.structuredContent);
}

void test("a tailoring run's server offers the one CV tool, and nothing else", () =>
  withRun(async (server) => {
    const reply = await (await connect(server)).call("tools/list", {});
    const names = Schema.decodeUnknownSync(ToolList)(reply.result).tools.map((tool) => tool.name);
    assert.deepEqual(names, ["ac_resume_propose_diff"]);
  }));

void test("the changes that pass reach the run, and the answer gives each rejected one's reason", () =>
  withRun(async (server, received) => {
    const otherEntry: Patch = { ...BULLET, cites: [12] };
    const unknown: Patch = { ...SUMMARY, cites: [99] };
    const answer = await propose(server, [SUMMARY, otherEntry, SKILLS, unknown]);
    assert.deepEqual(answer, {
      accepted: [0, 2],
      rejected: [
        { index: 1, reason: "cites_other_entry" },
        { index: 3, reason: "unknown_entry" },
      ],
    });
    assert.deepEqual(received, [[SUMMARY, SKILLS]]);
  }));

void test("a line added to an entry and a line removed from one reach the run, each citing its entry", () =>
  withRun(async (server, received) => {
    const noPlace: Patch = { ...ADDED, before: 3 };
    const otherEntry: Patch = { ...REMOVED, cites: [11] };
    const twice: Patch = { ...BULLET, entry: 12, cites: [12] };
    const answer = await propose(server, [ADDED, REMOVED, noPlace, otherEntry, twice]);
    assert.deepEqual(answer, {
      accepted: [0, 1],
      rejected: [
        { index: 2, reason: "no_such_place" },
        { index: 3, reason: "cites_other_entry" },
        { index: 4, reason: "conflicts" },
      ],
    });
    assert.deepEqual(received, [[ADDED, REMOVED]]);
  }));

void test("each call hands the run its whole list, so the run keeps the latest", () =>
  withRun(async (server, received) => {
    assert.deepEqual(await propose(server, [SUMMARY]), { accepted: [0], rejected: [] });
    assert.deepEqual(await propose(server, [BULLET, SKILLS]), { accepted: [0, 1], rejected: [] });
    assert.deepEqual(received, [[SUMMARY], [BULLET, SKILLS]]);
  }));

void test("a change its schema refuses keeps the whole call from the run", () =>
  withRun(async (server, received) => {
    const refused = [
      { kind: "move_bullet", entry: 11, bullet: 0, cites: [11] },
      { kind: "add_bullet", entry: 11, text: "Led the team.", cites: [11] },
      { ...ADDED, before: -1 },
      { ...ADDED, before: 0.5 },
      { ...ADDED, text: "a".repeat(1001) },
      { ...REMOVED, bullet: -1 },
      { ...BULLET, bullet: -1 },
      { ...BULLET, bullet: 0.5 },
      { ...BULLET, text: "a".repeat(1001) },
      { ...SUMMARY, cites: ["11"] },
    ];
    for (const patch of refused) assert.equal(await propose(server, [SUMMARY, patch]), "refused");
    assert.deepEqual(received, []);
  }));
