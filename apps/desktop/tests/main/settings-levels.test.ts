// The reasoning level saved beside the default model of a provider's own tool.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import { chooseAccount } from "../../src/main/codex-accounts.ts";
import { readSettings, settingsKeeper } from "../../src/main/settings-store.ts";
import { SettingsChangeSchema } from "../../src/shared/settings.ts";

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
