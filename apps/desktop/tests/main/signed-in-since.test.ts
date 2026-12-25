// When the app knows of a sign-in since a limit was told of. Made-up data only.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { withoutAccount } from "../../src/main/codex-accounts.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { settingsKeeper, readSettings } from "../../src/main/settings-store.ts";
import { signedInSince } from "../../src/main/signed-in-since.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { toolsOf } from "./tools-of.ts";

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
const since = signedInSince(toolsOf({ CODEX_HOME: home }), () => SETTINGS);
const WORK = "codex-0d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07";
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

void test("a sign-in of a Codex that keeps no file counts for its account alone", async () => {
  const empty = join(home, "keyring");
  mkdirSync(empty);
  const codexAccounts = [{ id: WORK, name: "Work", home: empty }];
  const signedInTo = (signedIn: Record<string, string>) => {
    const settings: Settings = { ...SETTINGS, codexAccounts, signedIn };
    const asks = signedInSince(toolsOf({ CODEX_HOME: empty }), () => settings);
    const of = (account: string | null) => runAgent(home, settings, { ...OWN, account });
    return Promise.all([asks(of(null), BEFORE), asks(of(WORK), BEFORE), asks(of(WORK), LATER)]);
  };
  assert.deepEqual(await signedInTo({ claude: SIGNED_IN }), [false, false, false]);
  assert.deepEqual(await signedInTo({ codex: SIGNED_IN }), [true, false, false]);
  assert.deepEqual(await signedInTo({ [WORK]: SIGNED_IN }), [false, true, false]);
});

void test("a removed Codex account takes the time of its sign-in along", () => {
  const signedIn = { codex: SIGNED_IN, [WORK]: SIGNED_IN };
  const settings: Settings = { ...SETTINGS, codexAccounts: [{ id: WORK, name: "Work" }], signedIn };
  assert.deepEqual(withoutAccount(settings, WORK).signedIn, { codex: SIGNED_IN });
});

void test("the time of a sign-in stays through a change of Settings and a restart", async () => {
  const file = join(home, "settings.json");
  const keeper = settingsKeeper(file, { language: "en", appearance: "system" });
  const signedIn = { claude: SIGNED_IN };
  await keeper.edit((current) => ({ ...current, signedIn }));
  await keeper.change({ appearance: "dark" });
  assert.deepEqual((await readSettings(file, ["en"])).settings.signedIn, signedIn);
});
