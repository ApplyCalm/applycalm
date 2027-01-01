// The parts of a CV's draft on a real workspace. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { draftsOf } from "../../src/main/cv-drafts.ts";
import { inWorkspace } from "./job-run-setup.ts";

const Short = Schema.Struct({ words: Schema.String.check(Schema.isMaxLength(5)) });

void test("a build that cannot read a CV draft leaves it for the build that saved it", () =>
  inWorkspace(async (workspace) => {
    const errors: unknown[] = [];
    const failed = (error: unknown) => void errors.push(error);
    const newer = draftsOf({ workspace, part: "build", schema: Schema.String, failed });
    const older = draftsOf({ workspace, part: "build", schema: Short, failed });
    newer.keep("A longer answer");
    await newer.settled();
    assert.equal(await older.load(), undefined);
    assert.equal(errors.length, 1);
    assert.equal(await newer.load(), "A longer answer");
    older.keep({ words: "new" });
    await older.settled();
    assert.deepEqual(await older.load(), { words: "new" });
  }));

void test("a draft that cannot be written stops none of the ones after it", () =>
  inWorkspace(async (workspace) => {
    const failed: unknown[] = [];
    const drafts = draftsOf({
      workspace,
      part: "build",
      schema: Short,
      failed: (error) => failed.push(error),
    });
    drafts.keep({ words: "far too long" });
    await drafts.settled();
    assert.deepEqual([failed.length, drafts.safe()], [1, false]);
    drafts.keep({ words: "short" });
    await drafts.settled();
    assert.equal(drafts.safe(), true);
    assert.deepEqual(await drafts.load(), { words: "short" });
  }));
