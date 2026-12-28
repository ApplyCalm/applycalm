import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { draftOf, keepDraft } from "../src/cv-drafts.ts";
import { storageLayer } from "../src/storage.ts";
import { inFolder, run } from "./folder.ts";

void test("each part of a CV's draft is there after a restart, the last one written alone", () =>
  inFolder(async (folder) => {
    await run(
      storageLayer(folder),
      Effect.gen(function* () {
        assert.equal(yield* draftOf("build"), undefined);
        yield* keepDraft("build", '{"parts":[]}');
        yield* keepDraft("build", '{"parts":["Rana"]}');
        yield* keepDraft("import", "{}");
      }),
    );
    const read = Effect.all([draftOf("build"), draftOf("import")]);
    assert.deepEqual(await run(storageLayer(folder), read), ['{"parts":["Rana"]}', "{}"]);
  }));

void test("a part that ended leaves no words behind, and the other part stays", () =>
  inFolder(async (folder) => {
    const left = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        yield* keepDraft("build", "Rana worked at Orchard Lane");
        yield* keepDraft("import", "{}");
        yield* keepDraft("build", undefined);
        const sql = yield* SqlClient.SqlClient;
        return yield* sql<{ part: string; body: string }>`SELECT part, body FROM cv_drafts`;
      }),
    );
    assert.deepEqual(
      left.map(({ part, body }) => [part, body]),
      [["import", "{}"]],
    );
  }));
