import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import usage from "../../src/migrations/0041_usage.ts";
import accounts from "../../src/migrations/0042_usage_price_accounts.ts";
import { DATABASE_FILE } from "../../src/storage.ts";
import { usagePrices } from "../../src/usage.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = { "0041_usage": usage };
const layerOf = (folder: string, migrations: Parameters<typeof SqliteMigrator.fromRecord>[0]) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );

// Made-up data only (AGENTS.md, rule 8).
const RATES = { input: 1.25, output: 10 };
const price = (model: string) => ({
  provider: "codex",
  model,
  ...RATES,
  cache_read: 0.5,
  cache_write: 2,
});
const priced = (account: string | null, model: string) => ({
  provider: "codex",
  account,
  model,
  ...RATES,
  cacheRead: 0.5,
  cacheWrite: 2,
});
const count = (turn: string, model: string, account: string | null, own_key: number) => ({
  turn_id: turn,
  model,
  account,
  own_key,
  provider: "codex",
  at: "2026-12-01T08:00:00.000Z",
  work: "cv",
});

void test("a provider's counts from before it had accounts keep their price as its own", () =>
  inFolder(async (folder) => {
    const claude = { ...price("sample"), provider: "claude" };
    const kept = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`INSERT INTO usage_prices ${sql.insert(claude)}`;
      const used = { ...count("1", "sample", null, 1), provider: "claude" };
      yield* sql`INSERT INTO usage_counts ${sql.insert(used)}`;
      // The same model of another provider, on an account of that one, takes nothing from it.
      yield* sql`INSERT INTO usage_counts ${sql.insert(count("2", "sample", "work", 1))}`;
    });
    await run(layerOf(folder, EARLIER), kept);
    const after = layerOf(folder, { ...EARLIER, "0042_usage_price_accounts": accounts });
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(yield* sql`SELECT provider, account, model FROM usage_counts ORDER BY turn_id`);
    });
    const [prices, counts] = await run(after, Effect.all([usagePrices, read]));
    assert.deepEqual(
      prices.map(({ provider, account, input }) => [provider, account, input]),
      [["claude", null, RATES.input]],
    );
    assert.deepEqual(counts, [
      { provider: "claude", account: null, model: "sample" },
      { provider: "codex", account: "work", model: "sample" },
    ]);
  }));

void test("a price from before stays with each account that paid by it, or is the provider's own where none did", () =>
  inFolder(async (folder) => {
    const kept = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      for (const model of ["both", "unused", "work alone"])
        yield* sql`INSERT INTO usage_prices ${sql.insert(price(model))}`;
      const counts = [
        count("1", "both", null, 1),
        count("2", "both", "work", 1),
        count("3", "both", "work", 1),
        count("4", "both", "plan", 0),
        count("5", "work alone", "work", 1),
      ];
      for (const one of counts) yield* sql`INSERT INTO usage_counts ${sql.insert(one)}`;
    });
    await run(layerOf(folder, EARLIER), kept);
    const after = layerOf(folder, { ...EARLIER, "0042_usage_price_accounts": accounts });
    assert.deepEqual(plain(await run(after, usagePrices)), [
      priced(null, "both"),
      priced("work", "both"),
      priced(null, "unused"),
      priced("work", "work alone"),
    ]);
    const old = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(yield* sql`SELECT * FROM usage_prices ORDER BY model`);
    });
    assert.deepEqual(await run(after, old), ["both", "unused", "work alone"].map(price));
  }));
