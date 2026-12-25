// When the app knows of a sign-in since a limit was told of. Made-up data only.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { runAgent } from "../../src/main/run-agent.ts";
import { settingsKeeper, readSettings } from "../../src/main/settings-store.ts";
import { signedInSince } from "../../src/main/signed-in-since.ts";
import type { Settings } from "../../src/shared/settings.ts";

const home = mkdtempSync(join(tmpdir(), "applycalm-signed-in-"));
after(() => rmSync(home, { recursive: true, force: true }));
const BEFORE = "2026-12-03T10:00:00.000Z";
const SIGNED_IN = "2026-12-03T11:00:00.000Z";
const LATER = "2026-12-03T12:00:00.000Z";
const SETTINGS: Settings = {
  language: "en",
  appearance: "light",
  signedIn: { claude: SIGNED_IN },
};
const since = signedInSince({ CODEX_HOME: home }, () => SETTINGS);
const OWN = { account: null, model: null, effort: null, serviceTier: null };
const agentOf = (cliModel?: string) =>
  runAgent(home, SETTINGS, cliModel === undefined ? OWN : { ...OWN, cliModel });

void test("a sign-in inside ApplyCalm counts for its tool alone", async () => {
  assert.equal(await since(agentOf("claude/opus"), BEFORE), true);
  assert.equal(await since(agentOf("claude/opus"), LATER), false);
  assert.equal(await since(agentOf("grok/sample"), BEFORE), false);
});

void test("Codex's own sign-in file tells of one made anywhere", async () => {
  assert.equal(await since(agentOf(), BEFORE), false);
  const file = join(home, "auth.json");
  writeFileSync(file, "{}");
  utimesSync(file, new Date(SIGNED_IN), new Date(SIGNED_IN));
  assert.equal(await since(agentOf(), BEFORE), true);
  assert.equal(await since(agentOf(), LATER), false);
});

void test("the time of a sign-in stays through a change of Settings and a restart", async () => {
  const file = join(home, "settings.json");
  const keeper = settingsKeeper(file, { language: "en", appearance: "system" });
  const signedIn = { claude: SIGNED_IN };
  await keeper.edit((current) => ({ ...current, signedIn }));
  await keeper.change({ appearance: "dark" });
  assert.deepEqual((await readSettings(file, ["en"])).settings.signedIn, signedIn);
});
