// The parts of a CV's draft on a real workspace. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { draftsOf } from "../../src/main/cv-drafts.ts";
import { inWorkspace } from "./job-run-setup.ts";

const Short = Schema.Struct({ words: Schema.String.check(Schema.isMaxLength(5)) });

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
