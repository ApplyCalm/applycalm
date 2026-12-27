// The reasoning level saved beside the default model of a provider's own tool.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import { chooseAccount, withoutAccount } from "../../src/main/codex-accounts.ts";
import { mergeSettings, readSettings, settingsKeeper } from "../../src/main/settings-store.ts";
import { type Settings, SettingsChangeSchema } from "../../src/shared/settings.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-levels-"));
after(() => rmSync(folder, { recursive: true, force: true }));

void test("a tool's level belongs to its model and clears on default or provider change", async () => {
  const file = join(folder, "settings.json");
  const keeper = settingsKeeper(file, { language: "en", appearance: "light" });
  const read = Schema.decodeUnknownSync(SettingsChangeSchema);
  const cliModel = "claude/opus";
  const pick = read({ cliModel, cliEffort: "high" });
  await keeper.change(pick);
  await keeper.change({ appearance: "dark" });
  assert.equal((await readSettings(file, [])).settings.cliEffort, "high");
  assert.equal((await keeper.change({ cliModel })).cliEffort, undefined);
  await keeper.change(pick);
  assert.equal((await keeper.change({ cliModel: "grok/grok-one" })).cliEffort, undefined);
  await keeper.change(pick);
  const openCode = { source: "direct", model: "openai/sample", effort: "low" } as const;
  assert.equal((await keeper.change(read({ openCode }))).cliEffort, undefined);
  assert.deepEqual((await readSettings(file, [])).settings.openCode, openCode);
  assert.throws(() => read({ cliEffort: "low" }));
  assert.throws(() => read({ piModel: "openai/sample", cliEffort: "low" }));
});

void test("switching to Codex clears a tool's level with its model", () => {
  const base = { language: "en", appearance: "system" } as const;
  const cli = { ...base, cliModel: "claude/opus", cliEffort: "high" };
  assert.deepEqual(chooseAccount(cli, null), base);
});

const WORK = { id: "codex-1d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07", name: "Work" };
const high = { effort: "high", serviceTier: null };
const LEVELLED: Settings = {
  language: "en",
  appearance: "system",
  codexAccounts: [WORK],
  codexModel: "gpt-made-up",
  levels: {
    "codex gpt-made-up": high,
    [`${WORK.id} gpt-made-up`]: high,
    "claude claude/opus": high,
  },
};

void test("the levels of an account go with it, and those of every other setup stay", () => {
  assert.deepEqual(withoutAccount(LEVELLED, WORK.id).levels, {
    "codex gpt-made-up": high,
    "claude claude/opus": high,
  });
});

void test("Reset of Codex takes the levels of the person's own Codex along", () => {
  const reset = { codexPath: "", codexModel: "", codexEffort: "", codexServiceTier: "" } as const;
  assert.deepEqual(mergeSettings(LEVELLED, reset).levels, {
    [`${WORK.id} gpt-made-up`]: high,
    "claude claude/opus": high,
  });
  // Another choice of a model is no reset.
  assert.deepEqual(mergeSettings(LEVELLED, { codexModel: "" }).levels, LEVELLED.levels);
});

void test("an edit that saves something first is waited for, and the next one builds on it", async () => {
  const keeper = settingsKeeper(join(folder, "waits.json"), LEVELLED);
  const first = Promise.withResolvers<void>();
  const order: string[] = [];
  const slow = keeper.edit(async (current) => {
    await first.promise;
    order.push("slow");
    return { ...current, appearance: "dark" };
  });
  const next = keeper.edit((current) => {
    order.push(current.appearance);
    return { ...current, language: "ar" };
  });
  first.resolve();
  await Promise.all([slow, next]);
  assert.deepEqual(order, ["slow", "dark"]);
  // One that fails first saves nothing, and holds up no other.
  await assert.rejects(keeper.edit(() => Promise.reject(new Error("The step failed."))));
  assert.equal(keeper.current().language, "ar");
  assert.equal((await keeper.change({ appearance: "light" })).appearance, "light");
});
