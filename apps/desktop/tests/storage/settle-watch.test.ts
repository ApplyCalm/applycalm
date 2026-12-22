// The look for quiet applications, on a real workspace.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { listThreadStates } from "@applycalm/core/threads";
import { Effect, ManagedRuntime } from "effect";
import { SqlClient } from "effect/sql";
import { settleQuiet } from "../../src/main/settle-watch.ts";
import type { SettleDays } from "../../src/shared/settings.ts";
import { testFolder } from "./folder.ts";

const folder = testFolder("settle-watch");
const DAY = 24 * 60 * 60 * 1000;

/** An application the person last touched `days` ago, made up (AGENTS.md, rule 8). */
const quietFor = (days: number) =>
  Effect.gen(function* () {
    const id = yield* addApplication({
      company: "Orchard Lane",
      roleTitle: `Planner, quiet for ${days} days`,
      location: null,
      sourceUrl: `https://orchard-lane.example/jobs/${days}`,
      status: "in_progress",
    });
    const sql = yield* SqlClient.SqlClient;
    const at = new Date(Date.now() - days * DAY).toISOString();
    yield* sql`UPDATE applications SET updated_at = ${at} WHERE id = ${id}`;
    return id;
  });

for (const [days, ages] of [
  [0, []],
  [7, [10, 40]],
  [14, [40]],
] as const satisfies readonly (readonly [SettleDays, readonly number[]])[])
  void test(`with ${days} days chosen, the page hears of each application that settled`, async () => {
    const at = join(folder, String(days));
    mkdirSync(at);
    const runtime = ManagedRuntime.make(storageLayer(at));
    try {
      const made = new Map<number, number>();
      for (const age of [1, 10, 40]) made.set(await runtime.runPromise(quietFor(age)), age);
      const told: (number | undefined)[] = [];
      await settleQuiet({
        workspace: (effect) => runtime.runPromise(effect),
        settings: () => ({ language: "en", appearance: "system", settleAfterDays: days }),
        changed: (id) => told.push(made.get(id)),
        failed: (error) => {
          throw error;
        },
      });
      assert.deepEqual(told, ages);
      const states = await runtime.runPromise(listThreadStates);
      assert.deepEqual(
        states
          .filter((state) => state.settledAt !== null)
          .map((state) => made.get(state.applicationId)),
        ages,
      );
    } finally {
      await runtime.dispose();
    }
  });
