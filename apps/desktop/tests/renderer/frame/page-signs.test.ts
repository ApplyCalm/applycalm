// What the sidebar's own rows show: how many applications need the person, whether the agent works,
// and whether the AI for new applications can't run, from what the app knows already. Made-up data.
import assert from "node:assert/strict";
import { test } from "node:test";
import { agentWorks, agentTrouble, needYou } from "../../../src/renderer/frame/page-signs.ts";
import type { KnownEntry } from "../../../src/shared/known-providers.ts";
import type { ProviderOverview } from "../../../src/shared/providers.ts";
import type { Settings } from "../../../src/shared/settings.ts";
import type { CodexOverview } from "../../../src/shared/settings-info.ts";

const row = (step: string | null, snoozed = false) => ({ step, snoozed });

void test("each application that waits on the person counts, but one put aside until later", () => {
  assert.equal(needYou([]), 0);
  assert.equal(needYou([row(null), row(null)]), 0);
  assert.equal(needYou([row("Review CV"), row(null), row("Agent stopped"), row("Allow", true)]), 2);
});

const line = (running: string | null) => ({ running, pages: 0, entries: [] });

void test("the agent works while the line has one at work, until it stands still for an answer", () => {
  assert.equal(agentWorks(undefined, []), false);
  assert.equal(agentWorks(line(null), [{ id: "1" }]), false);
  assert.equal(agentWorks(line("1"), [{ id: "1" }, { id: "2", agentAsks: true }]), true);
  assert.equal(agentWorks(line("2"), [{ id: "1" }, { id: "2", agentAsks: true }]), false);
  // One no longer listed is at work all the same.
  assert.equal(agentWorks(line("9"), []), true);
});

const EARLIER = "2026-12-25T08:00:00.000Z";
const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const KEYED = "claude-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const CODEX: Settings = { language: "en", appearance: "light" };
const ON_WORK: Settings = {
  ...CODEX,
  codexAccount: WORK,
  codexAccounts: [{ id: WORK, name: "Work", home: "/made/up/work" }],
};
const CLAUDE: Settings = { ...CODEX, cliModel: "claude/opus" };

const overview: CodexOverview = {
  state: "ready",
  binaryPath: "/made/up/codex",
  configuredPath: null,
  version: "1.2.3",
  signedIn: true,
  accountKind: "chatgpt",
  selectedModel: null,
  activeModel: "plain",
  ownModel: "plain",
  configuredEffort: null,
  configuredServiceTier: null,
  models: [],
  checkedAt: EARLIER,
  missingFiles: false,
};
const codex = (state: CodexOverview["state"], account: string | null = null): KnownEntry => ({
  kind: "codex",
  account,
  overview: { ...overview, state },
});
const claude = (state: "models" | "missing" | "signedOut" | "failed"): KnownEntry => ({
  kind: "cli",
  provider: "claude",
  catalog: { state, models: [] },
});
const tool = (id: "claude" | "grok" | "pi", state: ProviderOverview["state"]): KnownEntry => ({
  kind: "tool",
  checkedAt: EARLIER,
  overview: {
    id,
    state,
    version: "",
    binaryPath: null,
    foundIn: null,
    desktopApp: false,
    installable: true,
  },
});

void test("Codex, which new applications use, is warned about once it is missing or signed out", () => {
  assert.equal(agentTrouble(CODEX, []), undefined);
  assert.equal(agentTrouble(CODEX, [codex("ready")]), undefined);
  assert.equal(agentTrouble(CODEX, [codex("error")]), undefined);
  assert.deepEqual(agentTrouble(CODEX, [codex("signedOut")]), {
    provider: "codex",
    name: undefined,
    why: "signedOut",
  });
  assert.equal(agentTrouble(CODEX, [codex("missing")])?.why, "missing");
});

void test("only the account new applications use is warned about, by its name", () => {
  const known = [codex("signedOut"), codex("ready", WORK)];
  assert.equal(agentTrouble(ON_WORK, known), undefined);
  assert.deepEqual(agentTrouble(ON_WORK, [codex("ready"), codex("signedOut", WORK)]), {
    provider: "codex",
    name: "Work",
    why: "signedOut",
  });
});

void test("another provider's tool or list of models tells of it too, and no other provider's", () => {
  assert.equal(agentTrouble(CLAUDE, [claude("models"), codex("missing")]), undefined);
  assert.equal(agentTrouble(CLAUDE, [claude("failed")]), undefined);
  assert.equal(agentTrouble(CLAUDE, [claude("signedOut")])?.why, "signedOut");
  assert.equal(agentTrouble(CLAUDE, [tool("claude", "missing")])?.why, "missing");
  assert.equal(agentTrouble(CLAUDE, [tool("grok", "missing")]), undefined);
  const pi: Settings = { ...CODEX, piModel: "acme/plain" };
  assert.equal(agentTrouble(pi, [tool("pi", "missing")])?.provider, "pi");
});

void test("an answer about another file than the one set for the tool says nothing", () => {
  const moved: Settings = { ...CLAUDE, tools: { claude: { path: "/another/claude" } } };
  assert.equal(agentTrouble(moved, [tool("claude", "missing")]), undefined);
  assert.equal(agentTrouble({ ...CODEX, codexPath: "/another" }, [codex("missing")]), undefined);
});

void test("a run the tool refused is warned about, for the setup it ran with alone", () => {
  const refused: KnownEntry = { kind: "refused", provider: "claude", why: "signedOut" };
  assert.equal(agentTrouble(CLAUDE, [refused])?.why, "signedOut");
  assert.equal(agentTrouble(CLAUDE, [{ ...refused, account: KEYED }]), undefined);
  assert.equal(agentTrouble(CODEX, [refused]), undefined);
});
