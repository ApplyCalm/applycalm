// Which tools run with the person's own setup, from the saved settings to what a run reads.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { anyOwnSetup, runSettings } from "../../src/main/run-settings.ts";
import { readSettings, settingsKeeper } from "../../src/main/settings-store.ts";
import { parseSettings } from "../../src/shared/settings.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-run-settings-"));
after(() => rmSync(folder, { recursive: true, force: true }));

void test("the tools that run with the person's own setup are saved, and none is no list", async () => {
  const file = join(folder, "settings.json");
  const keeper = settingsKeeper(file, { language: "en", appearance: "system", ownSetup: true });
  const { ownSetup: works } = runSettings(keeper.current);
  assert.deepEqual(
    [works("codex"), works("claude"), anyOwnSetup(keeper.current())],
    [true, false, true],
  );
  await keeper.change({ ownSetupTools: ["claude"] });
  await keeper.change({ ownSetup: false });
  assert.deepEqual([works("codex"), works("claude"), works("grok")], [false, true, false]);
  assert.equal(anyOwnSetup(keeper.current()), true);
  const saved = await keeper.change({ appearance: "dark" });
  assert.deepEqual(await readSettings(file, ["en"]), { settings: saved });
  assert.throws(() => parseSettings({ ...saved, ownSetupTools: ["other"] }));
  await keeper.change({ ownSetupTools: ["claude", "opencode"] });
  assert.deepEqual([works("codex"), works("claude"), works("opencode")], [false, true, true]);
  await keeper.change({ ownSetupTools: ["opencode"] });
  assert.deepEqual([works("claude"), works("opencode")], [false, true]);
  // Each tool that has a switch can be on at once.
  const all = ["opencode", "antigravity", "kiro", "claude", "grok", "pi"] as const;
  await keeper.change({ ownSetupTools: [...all] });
  assert.deepEqual([...all, "codex" as const].map(works), [...all.map(() => true), false]);
  const off = await keeper.change({ ownSetupTools: [] });
  assert.deepEqual(["ownSetupTools" in off, anyOwnSetup(off)], [false, false]);
});
