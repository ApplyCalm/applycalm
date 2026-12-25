// The posting watch's storage (ARCHITECTURE §6.3; PRD, Journey B step 10): which postings are
// checked, and what an answer of the job's address changes. Claude chose these while the owner was
// away (PROGRESS, Questions 24).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication, ApplicationNotFound, type NewApplication } from "../src/applications.ts";
import { dueTurn } from "../src/fit.ts";
import {
  closedBeforeApplying,
  keepPostingAnswer,
  postingDue,
  postingsDue,
  postingToCheck,
} from "../src/postings.ts";
import { moveApplication } from "../src/tracking.ts";
import { atTime, failure, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder, plain } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://jobs.example.com/orchard-lane/support";
const job = (
  status: NewApplication["status"],
  sourceUrl: string | null = LINK,
): NewApplication => ({
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl,
  status,
});
const HOUR = 60 * MINUTE;

/** The posting columns, the status and the last change of each application, the first first. */
const columns = (folder: string) =>
  inStore(
    folder,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(
        yield* sql`
          SELECT status, posting_state AS state, posting_checked_at AS checkedAt,
            posting_closed_at AS closedAt, updated_at AS updatedAt
          FROM applications ORDER BY id
        `,
      );
    }),
  );

void test("a posting is due when it was never checked, or last checked a day ago or more", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(job("in_progress")));
    const posting = { application, address: LINK };
    assert.deepEqual(await atTime(folder, NOW, postingsDue(1)), [posting]);
    await atTime(folder, NOW, keepPostingAnswer(application, "other"));
    assert.deepEqual(await atTime(folder, NOW + 24 * HOUR - MINUTE, postingsDue(1)), []);
    assert.deepEqual(await atTime(folder, NOW + 24 * HOUR, postingsDue(1)), [posting]);
  }));

void test("a posting is due after as many days as the person chose", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(job("in_progress")));
    const posting = { application, address: LINK };
    await atTime(folder, NOW, keepPostingAnswer(application, "other"));
    const early = NOW + 72 * HOUR - MINUTE;
    assert.deepEqual(await atTime(folder, early, postingsDue(3)), []);
    assert.equal(await atTime(folder, early, postingDue(application, 3)), undefined);
    assert.deepEqual(await atTime(folder, NOW + 72 * HOUR, postingsDue(3)), [posting]);
    assert.deepEqual(await atTime(folder, NOW + 72 * HOUR, postingDue(application, 3)), posting);
  }));

void test("one application's posting is due on its own just when the list holds it", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(job("in_progress")));
    const archived = await atTime(folder, NOW, addApplication(job("archived")));
    const posting = { application, address: LINK };
    assert.deepEqual(await atTime(folder, NOW, postingDue(application, 1)), posting);
    assert.equal(await atTime(folder, NOW, postingDue(archived, 1)), undefined);
    assert.equal(await atTime(folder, NOW, postingDue(99, 1)), undefined);
    await atTime(folder, NOW, keepPostingAnswer(application, "other"));
    assert.equal(
      await atTime(folder, NOW + 24 * HOUR - MINUTE, postingDue(application, 1)),
      undefined,
    );
    assert.deepEqual(await atTime(folder, NOW + 24 * HOUR, postingDue(application, 1)), posting);
    await atTime(folder, NOW + 24 * HOUR, keepPostingAnswer(application, "closed"));
    assert.equal(await atTime(folder, NOW + 48 * HOUR, postingDue(application, 1)), undefined);
  }));

void test("a posting with no link, of an archived application, or found closed is never due", () =>
  inFolder(async (folder) => {
    await atTime(folder, NOW, addApplication(job("in_progress", null)));
    await atTime(folder, NOW, addApplication(job("archived")));
    const closed = await atTime(folder, NOW, addApplication(job("inbox")));
    await atTime(folder, NOW, keepPostingAnswer(closed, "closed"));
    const sent = await atTime(folder, NOW, addApplication(job("applied")));
    assert.deepEqual(await atTime(folder, NOW + 48 * HOUR, postingsDue(1)), [
      { application: sent, address: LINK },
    ]);
  }));

void test("opening an application checks its posting at once, unless it has none to check", () =>
  inFolder(async (folder) => {
    const open = await atTime(folder, NOW, addApplication(job("in_progress")));
    await atTime(folder, NOW, keepPostingAnswer(open, "open"));
    assert.deepEqual(await atTime(folder, NOW + MINUTE, postingToCheck(open)), {
      application: open,
      address: LINK,
    });
    const unlinked = await atTime(folder, NOW, addApplication(job("in_progress", null)));
    const archived = await atTime(folder, NOW, addApplication(job("archived")));
    const closed = await atTime(folder, NOW, addApplication(job("in_progress")));
    await atTime(folder, NOW, keepPostingAnswer(closed, "closed"));
    for (const none of [unlinked, archived, closed])
      assert.equal(await atTime(folder, NOW, postingToCheck(none)), undefined);
    const missing = await failure(folder, postingToCheck(99));
    assert.ok(missing instanceof ApplicationNotFound);
  }));

void test("a posting closed before the person applied settles the application, and no turn is due", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(job("in_progress")));
    assert.equal(await inStore(folder, dueTurn(application)), "job");
    const at = NOW + HOUR;
    assert.equal(await atTime(folder, at, keepPostingAnswer(application, "closed")), "settled");
    assert.deepEqual(await columns(folder), [
      {
        status: "in_progress",
        state: "closed",
        checkedAt: iso(at),
        closedAt: iso(at),
        updatedAt: iso(at),
      },
    ]);
    assert.equal(await inStore(folder, closedBeforeApplying(application)), true);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
  }));

void test("a posting closed after the person applied notes the day, and the status stays", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(job("in_progress")));
    await atTime(folder, NOW + MINUTE, moveApplication(application, "applied"));
    const at = NOW + HOUR;
    assert.equal(await atTime(folder, at, keepPostingAnswer(application, "closed")), "closed");
    assert.deepEqual(await columns(folder), [
      {
        status: "applied",
        state: "closed",
        checkedAt: iso(at),
        closedAt: iso(at),
        updatedAt: iso(at),
      },
    ]);
    assert.equal(await inStore(folder, closedBeforeApplying(application)), false);
  }));

void test("an open answer marks the posting open, and any other answer only keeps when it came", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(job("in_progress")));
    assert.equal(
      await atTime(folder, NOW + MINUTE, keepPostingAnswer(application, "open")),
      "kept",
    );
    assert.equal(await atTime(folder, NOW + HOUR, keepPostingAnswer(application, "other")), "kept");
    assert.deepEqual(await columns(folder), [
      {
        status: "in_progress",
        state: "open",
        checkedAt: iso(NOW + HOUR),
        closedAt: null,
        updatedAt: iso(NOW),
      },
    ]);
    assert.equal(await inStore(folder, closedBeforeApplying(application)), false);
  }));

void test("a closed posting stays closed, on the day it closed, whatever a later answer says", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(job("in_progress")));
    await atTime(folder, NOW, keepPostingAnswer(application, "closed"));
    assert.equal(await atTime(folder, NOW + HOUR, keepPostingAnswer(application, "open")), "kept");
    assert.equal(
      await atTime(folder, NOW + HOUR, keepPostingAnswer(application, "closed")),
      "kept",
    );
    assert.deepEqual(await columns(folder), [
      {
        status: "in_progress",
        state: "closed",
        checkedAt: iso(NOW + HOUR),
        closedAt: iso(NOW),
        updatedAt: iso(NOW),
      },
    ]);
  }));

void test("an answer for an application that is not there is refused", () =>
  inFolder(async (folder) => {
    const missing = await failure(folder, keepPostingAnswer(99, "closed"));
    assert.ok(missing instanceof ApplicationNotFound);
  }));
