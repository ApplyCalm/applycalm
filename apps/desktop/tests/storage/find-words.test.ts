// The name of a job search as its words change (ARCHITECTURE §6.6), on real storage.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addLook, beginRead, lookOf } from "@applycalm/core/job-looks";
import { renameSearch } from "@applycalm/core/searches";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { toSearch } from "../../src/main/find-words.ts";

const AGENT = { provider: "codex", model: null } as const;

/** The name of a search called `name` that has a page of a site and `wishes`, once its words change. */
async function renamed(
  name: string,
  wishes: readonly string[],
  site = "jobs.example.com",
): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "applycalm-words-"));
  const steps = Effect.gen(function* () {
    const search = yield* addLook("Made up", wishes);
    const page = { address: `https://${site}/all`, title: "", profile: "p" };
    yield* beginRead(search, page);
    yield* renameSearch(search, name);
    yield* toSearch({ search: String(search), wishes: ["Maps"], to: AGENT });
    return (yield* lookOf(search)).name;
  });
  try {
    return await Effect.runPromise(steps.pipe(Effect.provide(storageLayer(folder)), Effect.scoped));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

void test("a name the app gave follows the words, and one the person chose stays", async () => {
  assert.equal(await renamed("Survey · jobs.example.com", ["Survey"]), "Maps");
  assert.equal(await renamed("My next step", ["Survey"]), "My next step");
  assert.equal(await renamed("jobs.example.com", []), "jobs.example.com");
});

void test("a site too long to stand beside a name tells nothing of who chose it", async () => {
  const site = `${"s".repeat(35)}.${"t".repeat(36)}.test`;
  assert.equal(await renamed(site, ["Survey"], site), site);
});
