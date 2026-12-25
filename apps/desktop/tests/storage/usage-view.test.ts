// What the Usage page is given, read from a real workspace and by the page's own schema. Made-up
// data only.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { startUsage } from "@applycalm/core/usage";
import { Effect } from "effect";
import { storedStatus } from "../../src/main/listed-status.ts";
import { usageView } from "../../src/main/usage-view.ts";
import { StatusSchema } from "../../src/shared/applications.ts";
import { parseUsage } from "../../src/shared/usage.ts";

void test("the page reads the counts of an application at every status", async () => {
  const folder = await mkdtemp(join(tmpdir(), "applycalm-usage-view-"));
  const at = new Date().toISOString();
  const statuses = StatusSchema.literals;
  const made = Effect.gen(function* () {
    for (const status of statuses) {
      const application = yield* addApplication({
        company: "Bright Harbour",
        roleTitle: "Map maker",
        location: null,
        sourceUrl: null,
        status: storedStatus(status),
      });
      const turn = { turn: status, at, provider: "codex", account: null, application };
      yield* startUsage(turn, "made-up-large");
    }
    return yield* usageView(0);
  });
  try {
    const usage = parseUsage(
      await Effect.runPromise(Effect.scoped(Effect.provide(made, storageLayer(folder)))),
    );
    assert.deepEqual(
      usage.applications.map(({ status }) => status),
      statuses,
    );
    assert.equal(usage.rows.length, statuses.length);
    assert.equal(usage.keptDays, 92);
  } finally {
    await rm(folder, { recursive: true });
  }
});
