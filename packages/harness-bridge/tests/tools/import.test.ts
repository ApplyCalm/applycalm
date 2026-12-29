import assert from "node:assert/strict";
import { test } from "node:test";
import { Option, Schema } from "effect";
import type { ImportProposal } from "../../src/tools/import.ts";
import { startImportTools, type ToolServer } from "../../src/tools/server.ts";
import { connect } from "../../src/mcp-client.ts";

// Made-up data only (AGENTS.md, rule 8).
const ENGLISH = "rana-support.pdf";
const ARABIC = "رنا-دعم.docx";

const contact = { fullName: "Rana Example", email: null, phone: null, location: null, links: [] };
const cv = (file: string, entryIds: string[]) => ({
  file,
  language: file === ARABIC ? "ar" : "en",
  name: "Support",
  title: "Support engineer",
  summary: "",
  contact,
  entryIds,
});
const ROLE = {
  id: "orchard",
  type: "role" as const,
  org: "Orchard Lane",
  title: "Support engineer",
  startDate: "2021",
  endDate: null,
  bullets: ["Answered billing questions for 2,000 shops."],
  skills: ["Writing"],
  files: [ENGLISH, ARABIC],
};
const PROPOSAL: ImportProposal = {
  cvs: [cv(ENGLISH, ["orchard"]), cv(ARABIC, ["orchard"])],
  entries: [ROLE],
};

const CallResult = Schema.Struct({
  isError: Schema.Boolean,
  content: Schema.Array(
    Schema.Struct({ type: Schema.String, text: Schema.optionalKey(Schema.String) }),
  ),
});
const Failure = Schema.fromJsonString(Schema.Struct({ message: Schema.String }));
const ToolList = Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) });

/** A tool server for one import of `files`, with every proposal it passed on. */
async function withRun(
  files: readonly string[],
  body: (server: ToolServer, received: ImportProposal[]) => Promise<void>,
  cvEach = true,
) {
  const received: ImportProposal[] = [];
  const server = await startImportTools({
    files,
    cvEach,
    propose: (proposal) => received.push(proposal),
  });
  try {
    await body(server, received);
  } finally {
    await server.stop();
  }
}

/** The tool's answer: refused, with the words the agent reads, or taken. */
async function propose(server: ToolServer, proposal: object) {
  const connection = await connect(server);
  const reply = await connection.call("tools/call", {
    name: "ac_profile_import_propose",
    arguments: proposal,
  });
  if (reply.error !== undefined) return { refused: true, words: reply.error.message };
  const result = Schema.decodeUnknownSync(CallResult)(reply.result);
  if (!result.isError) return { refused: false, words: "" };
  const text = result.content[0]?.text ?? "";
  const words = Schema.decodeUnknownOption(Failure)(text);
  return { refused: true, words: Option.isSome(words) ? words.value.message : text };
}

void test("an import's server offers the one import tool, and nothing else", () =>
  withRun([ENGLISH], async (server) => {
    const reply = await (await connect(server)).call("tools/list", {});
    const names = Schema.decodeUnknownSync(ToolList)(reply.result).tools.map((tool) => tool.name);
    assert.deepEqual(names, ["ac_profile_import_propose"]);
  }));

const Described = Schema.Struct({ description: Schema.optionalKey(Schema.String) });
const EntryDates = Schema.Struct({
  tools: Schema.Array(
    Schema.Struct({
      inputSchema: Schema.Struct({
        properties: Schema.Struct({
          entries: Schema.Struct({
            items: Schema.Struct({
              properties: Schema.Struct({ startDate: Described, endDate: Described }),
            }),
          }),
        }),
      }),
    }),
  ),
});

// A start with no end prints as "to now" on a CV, so a finished entry's one date is its end, as the
// owner chose on 2026-12-07 (ARCHITECTURE §6.2, council on 153).
void test("the import tool tells the agent how to write a date, that a finished entry's one date is its end, and when an end is null", () =>
  withRun([ENGLISH], async (server) => {
    const reply = await (await connect(server)).call("tools/list", {});
    const [tool] = Schema.decodeUnknownSync(EntryDates)(reply.result).tools;
    const dates = tool?.inputSchema.properties.entries.items.properties;
    // A month takes ASCII digits only, so an Arabic CV's dates are rewritten (council on 153).
    for (const date of [dates?.startDate, dates?.endDate]) {
      assert.match(date?.description ?? "", /in the digits 0 to 9, as 2021 or 2021-03/);
      assert.match(date?.description ?? "", /٢٠٢١/);
    }
    const [start, end] = [dates?.startDate.description ?? "", dates?.endDate.description ?? ""];
    assert.match(start, /a finished entry with one date, which goes in endDate/);
    assert.match(end, /A finished entry with one date\b.* gives it here/);
    assert.match(
      end,
      /null when the person still holds it, as when the file says now, present, since or حتى الآن/,
    );
    assert.match(end, /and when the file gives no date at all/);
  }));

void test("a proposal on the run's files reaches the run as the agent sent it", () =>
  withRun([ENGLISH, ARABIC], async (server, received) => {
    const answer = await propose(server, PROPOSAL);
    assert.equal(answer.refused, false);
    assert.deepEqual(received, [PROPOSAL]);
  }));

void test("a file the run did not read is refused, and nothing reaches the run", () =>
  withRun([ENGLISH], async (server, received) => {
    const answer = await propose(server, PROPOSAL);
    assert.equal(answer.refused, true);
    assert.match(answer.words, /no file named "رنا-دعم.docx"/);
    assert.deepEqual(received, []);
  }));

void test("an entry found in a file the run did not read is refused", () =>
  withRun([ENGLISH], async (server, received) => {
    const answer = await propose(server, { ...PROPOSAL, cvs: [cv(ENGLISH, ["orchard"])] });
    assert.equal(answer.refused, true);
    assert.match(answer.words, /no file named "رنا-دعم.docx"/);
    assert.deepEqual(received, []);
  }));

void test("two CVs for one file are refused", () =>
  withRun([ENGLISH], async (server, received) => {
    const one = { ...ROLE, files: [ENGLISH] };
    const answer = await propose(server, {
      cvs: [cv(ENGLISH, ["orchard"]), cv(ENGLISH, [])],
      entries: [one],
    });
    assert.equal(answer.refused, true);
    assert.match(answer.words, /has two CVs/);
    assert.deepEqual(received, []);
  }));

void test("two entries with one id are refused", () =>
  withRun([ENGLISH, ARABIC], async (server, received) => {
    const answer = await propose(server, { ...PROPOSAL, entries: [ROLE, ROLE] });
    assert.equal(answer.refused, true);
    assert.match(answer.words, /Two entries have the id "orchard"/);
    assert.deepEqual(received, []);
  }));

void test("a CV that lists an entry the proposal does not hold is refused", () =>
  withRun([ENGLISH, ARABIC], async (server, received) => {
    const answer = await propose(server, {
      ...PROPOSAL,
      cvs: [cv(ENGLISH, ["orchard", "lumen"]), cv(ARABIC, [])],
    });
    assert.equal(answer.refused, true);
    assert.match(answer.words, /lists the entry "lumen"/);
    assert.deepEqual(received, []);
  }));

void test("a proposal with no CV, or a bullet past its length, is refused by its schema", () =>
  withRun([ENGLISH, ARABIC], async (server, received) => {
    assert.equal((await propose(server, { cvs: [], entries: [] })).refused, true);
    const long = { ...ROLE, bullets: ["a".repeat(1001)] };
    assert.equal((await propose(server, { ...PROPOSAL, entries: [long] })).refused, true);
    assert.deepEqual(received, []);
  }));

void test("a proposal that leaves a file out is asked for again, and the whole one takes its place", () =>
  withRun([ENGLISH, ARABIC], async (server, received) => {
    const part = { cvs: [cv(ENGLISH, [])], entries: [] };
    const answer = await propose(server, part);
    assert.equal(answer.refused, true);
    assert.match(answer.words, /No CV for "رنا-دعم.docx"/);
    assert.deepEqual(received, [part], "it stands if the agent gives up");
    assert.equal((await propose(server, PROPOSAL)).refused, false);
    assert.deepEqual(received, [part, PROPOSAL]);
    assert.match((await propose(server, PROPOSAL)).words, /already has a proposal/);
  }));

void test("a file that holds no CV can stay out when the agent says so again", () =>
  withRun([ENGLISH, ARABIC], async (server, received) => {
    const part = { cvs: [cv(ENGLISH, [])], entries: [] };
    assert.equal((await propose(server, part)).refused, true);
    assert.equal((await propose(server, part)).refused, false);
    assert.deepEqual(received, [part, part]);
  }));

void test("the missing CV sent alone replaces no CV the run has", () =>
  withRun([ENGLISH, ARABIC], async (server, received) => {
    const part = { cvs: [cv(ENGLISH, [])], entries: [] };
    assert.equal((await propose(server, part)).refused, true);
    const alone = await propose(server, { cvs: [cv(ARABIC, [])], entries: [] });
    assert.equal(alone.refused, true);
    assert.match(
      alone.words,
      /lost what you gave before: "rana-support.pdf"\. Send the whole proposal/,
    );
    assert.deepEqual(received, [part]);
    assert.equal((await propose(server, PROPOSAL)).refused, false);
    assert.deepEqual(received, [part, PROPOSAL]);
  }));

void test("a second proposal that lost an entry of a file is refused, and one that merged it is not", () =>
  withRun([ENGLISH, ARABIC], async (server, received) => {
    const part = { cvs: [cv(ENGLISH, ["orchard"])], entries: [{ ...ROLE, files: [ENGLISH] }] };
    assert.equal((await propose(server, part)).refused, true);
    const gone = { cvs: [cv(ENGLISH, []), cv(ARABIC, [])], entries: [] };
    assert.match((await propose(server, gone)).words, /lost what you gave before: "orchard"\./);
    const unlisted = { ...PROPOSAL, cvs: [cv(ENGLISH, []), cv(ARABIC, ["orchard"])] };
    assert.match((await propose(server, unlisted)).words, /lost what you gave before: "orchard"\./);
    assert.deepEqual(received, [part]);
    const merged = {
      cvs: [cv(ENGLISH, ["both"]), cv(ARABIC, ["both"])],
      entries: [{ ...ROLE, id: "both", org: "ORCHARD LANE" }],
    };
    assert.equal((await propose(server, merged)).refused, false);
    assert.deepEqual(received, [part, merged]);
  }));

void test("a second proposal that gives an entry's id to another one lost the first", () =>
  withRun([ENGLISH, ARABIC], async (server, received) => {
    const first = { ...ROLE, files: [ENGLISH], startDate: "2020", endDate: "2021" };
    const part = { cvs: [cv(ENGLISH, ["orchard"])], entries: [first] };
    assert.equal((await propose(server, part)).refused, true);
    const both = (entry: object) => ({
      cvs: [cv(ENGLISH, ["orchard"]), cv(ARABIC, ["orchard"])],
      entries: [{ ...first, files: [ENGLISH, ARABIC], ...entry }],
    });
    for (const other of [
      { org: "Mill Studio", title: "Cartographer", startDate: "2023", endDate: "2024" },
      { org: "Mill Studio", title: "Cartographer", files: [ARABIC] },
      { title: "Cartographer", startDate: "2023", endDate: "2024" },
      { startDate: "2023", endDate: "2024" },
      { type: "project" as const },
    ])
      assert.match((await propose(server, both(other))).words, /you gave before: "orchard"\./);
    assert.deepEqual(received, [part]);
    // A name written better, or a date with its month, is still the same entry.
    const better = both({ title: "Senior support lead", startDate: "2020-03" });
    assert.equal((await propose(server, better)).refused, false);
    assert.deepEqual(received, [part, better]);
  }));

void test("the texts of one page make one CV, so none of them needs its own", () =>
  withRun(
    [ENGLISH, ARABIC],
    async (server, received) => {
      const one = { cvs: [cv(ENGLISH, ["orchard"])], entries: [ROLE] };
      assert.equal((await propose(server, one)).refused, false);
      assert.deepEqual(received, [one]);
    },
    false,
  ));

void test("after one proposal is taken, a second is refused and the first stays", () =>
  withRun([ENGLISH, ARABIC], async (server, received) => {
    assert.equal((await propose(server, PROPOSAL)).refused, false);
    const second = await propose(server, { ...PROPOSAL, entries: [{ ...ROLE, title: "Lead" }] });
    assert.equal(second.refused, true);
    assert.match(second.words, /already has a proposal/);
    assert.deepEqual(received, [PROPOSAL]);
  }));
