// The fields the person pointed at reach the turn that fills the form with their words, each with
// its ref on the page now, or with word that the page shows it no more.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { FieldAt } from "@applycalm/browser-engine/pointed";
import { shownMessages } from "@applycalm/core/attachments";
import { keepMessage } from "@applycalm/core/messages";
import { endRun, startRun } from "@applycalm/core/runs";
import { fillingTurn } from "../../src/main/job-fill.ts";
import type { NextTurns } from "../../src/main/job-next.ts";
import { keptPictures } from "../../src/main/job-pictures.ts";
import { fieldsNow, pointedOn, whileAgents } from "../../src/main/job-pointed.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "./approved-fill.ts";

// Made-up data only (AGENTS.md, rule 8).
const CITY = {
  question: "Which city do you live in?",
  kind: "textbox" as const,
  nth: 1,
  of: 1,
  page: ORCHARD,
};
const WORDS = "Should say Berlin.";
const shown: readonly FieldAt[] = [
  { ref: "e4", field: { ...CITY, question: "Phone" } },
  { ref: "e9", field: CITY },
];

void test("a field the page still shows is told with its ref, and one it does not as not found", () => {
  const gone = { ...CITY, question: "Which street?" };
  assert.deepEqual(pointedOn([{ words: WORDS, fields: [CITY, gone] }], shown), [
    {
      words: WORDS,
      fields: [
        { ...CITY, ref: "e9" },
        { ...gone, notFound: true },
      ],
    },
  ]);
});

/** A tab whose read ends as `aside` does. */
const reads = (aside: () => Promise<unknown>) => {
  const ends: Pick<PageReader, "aside"> = {
    aside: async () => {
      await aside();
      return { refused: "page_changed" };
    },
  };
  return ends;
};

const { signal: going } = new AbortController();

void test("a page that cannot be read, or moved on meanwhile, shows no field", async () => {
  assert.deepEqual(await fieldsNow(undefined, going), []);
  assert.deepEqual(
    await fieldsNow(
      reads(() => Promise.resolve()),
      going,
    ),
    [],
  );
  assert.deepEqual(
    await fieldsNow(
      reads(() => Promise.reject(new Error("Target closed"))),
      going,
    ),
    [],
  );
  // A mistake of the app's own is no page that moved on.
  await assert.rejects(
    fieldsNow(
      reads(() => Promise.reject(new TypeError("no such thing"))),
      going,
    ),
  );
});

void test("the agent hears nothing of a page the person drives, or once its turn was stopped", async () => {
  const [stop, seen] = [new AbortController(), { persons: true, reads: 0 }];
  const fields = (then: () => void) => () => {
    seen.reads += 1;
    then();
    return Promise.resolve(shown);
  };
  const persons = () => seen.persons;
  // The person had the tab before the read, and then takes it, or ends the turn, during one.
  assert.equal(
    await whileAgents(
      fields(() => undefined),
      persons,
      stop.signal,
    ),
    undefined,
  );
  assert.equal(seen.reads, 0);
  seen.persons = false;
  assert.equal(
    await whileAgents(
      fields(() => undefined),
      persons,
      stop.signal,
    ),
    shown,
  );
  const takes = () => {
    seen.persons = true;
  };
  assert.equal(await whileAgents(fields(takes), persons, stop.signal), undefined);
  seen.persons = false;
  assert.equal(
    await whileAgents(
      fields(() => stop.abort()),
      persons,
      stop.signal,
    ),
    undefined,
  );
  // A field that was not looked for is told as no more than the message holds.
  assert.deepEqual(pointedOn([{ words: WORDS, fields: [CITY] }], undefined), [
    { words: WORDS, fields: [CITY] },
  ]);
});

void test("the turn after a message about a field has the words, and says the page did not show it", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-pointed-"));
  try {
    const workspace = openWorkspace(folder);
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    await workspace(keepMessage(application, { text: WORDS, fields: [CITY] }));
    const next: NextTurns = {
      workspace,
      folder,
      changed: () => undefined,
      playbooks: [],
      appLanguage: () => "en",
      runTurn: () => Promise.resolve(false),
      runIfIdle: () => Promise.resolve(false),
    };
    const { turn } = await fillingTurn(next, application, LINK);
    const run = await workspace(startRun(application, "codex"));
    assert.ok(typeof turn === "function");
    const { task } = await turn(new AbortController().signal);
    await workspace(endRun(run, "ended"));
    const data: unknown = JSON.parse(task.slice(task.lastIndexOf("\n") + 1));
    assert.ok(typeof data === "object" && data !== null && "pointed" in data);
    const field = { question: CITY.question, kind: "textbox", notFound: true };
    assert.deepEqual(data.pointed, [{ words: WORDS, fields: [field] }]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("a message with a file keeps its fields, which the feed shows again", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-pointed-"));
  try {
    const workspace = openWorkspace(folder);
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const pictures = [{ name: "note.txt", text: "Berlin since May.", size: 17 }];
    const sent = { application: String(application), text: WORDS, pictures, fields: [CITY] };
    assert.deepEqual(await keptPictures(workspace, folder, sent), { kept: true });
    const kept = (await workspace(shownMessages(application))).find(({ text }) => text === WORDS);
    assert.deepEqual(kept?.fields, [CITY]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
