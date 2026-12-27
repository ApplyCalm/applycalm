// What the sidebar's own rows show: how many applications need the person, whether the agent works,
// and whether the AI for new applications can't run, from what the app knows already. Made-up data.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../locales/en/app.json" with { type: "json" };
import {
  agentTrouble,
  importSign,
  needYou,
  withSigns,
} from "../../../src/renderer/frame/page-signs.ts";
import { waitingNow } from "../../../src/renderer/frame/waiting-now.ts";
import type { Listed, Status, Waiting } from "../../../src/renderer/preview/model.ts";
import type { KnownEntry } from "../../../src/shared/known-providers.ts";
import type { ProviderOverview } from "../../../src/shared/providers.ts";
import type { Settings } from "../../../src/shared/settings.ts";
import type { CodexOverview } from "../../../src/shared/settings-info.ts";

const i18n = createInstance();
await i18n.init({
  lng: "en",
  resources: { en: { app: en } },
  ns: ["app"],
  defaultNS: "app",
  fallbackLng: false,
  interpolation: { escapeValue: false },
});
const t = i18n.getFixedT("en");

const NOW = new Date("2026-12-28T10:00:00.000Z");
const listed = (id: string, waiting?: Waiting, status: Status = "needsYou"): Listed => ({
  id,
  role: `Role ${id}`,
  company: `Company ${id}`,
  changed: NOW,
  status,
  ...(waiting === undefined ? {} : { waiting }),
});

void test("each application that waits on the person counts, but one put aside until later", () => {
  assert.deepEqual(needYou([]), { asks: 0, ready: 0 });
  assert.deepEqual(needYou(waitingNow({ workingOn: [listed("1")], now: NOW })), {
    asks: 0,
    ready: 0,
  });
  const workingOn = [
    listed("1", "cvChanges"),
    listed("2"),
    listed("3", "stopped"),
    listed("4", "approval"),
  ];
  const threads = [{ applicationId: "4", snoozedUntil: "2026-12-28T12:00:00.000Z" }];
  assert.deepEqual(needYou(waitingNow({ workingOn, threads, now: NOW })), { asks: 2, ready: 0 });
});

void test("those that are ready to submit are told apart, whichever way the page knows it", () => {
  const workingOn = [
    listed("1", "ready", "ready"),
    listed("2", "savedStatus", "ready"),
    listed("3", "savedStatus"),
    listed("4", "stopped"),
  ];
  assert.deepEqual(needYou(waitingNow({ workingOn, now: NOW })), { asks: 2, ready: 2 });
});

void test("one in the waiting line counts only while its helper waits for a yes", () => {
  const workingOn = [listed("1", "stopped"), listed("2", "helper"), listed("3", "form")];
  const line = { entries: [{ application: "2" }, { application: "3" }] };
  assert.deepEqual(needYou(waitingNow({ workingOn, line, now: NOW })), { asks: 2, ready: 0 });
});

void test("the CVs' row shows that the AI reads an import, and one that waits on the person", () => {
  assert.equal(importSign(t, undefined, "en"), undefined);
  assert.equal(importSign(t, null, "en"), undefined);
  const reads = { kind: "works", words: "The AI is reading your CVs" };
  assert.deepEqual(importSign(t, "reading", "en"), reads);
  const waits = { kind: "count", count: "1", words: "Your CV import waits for you" };
  assert.deepEqual(importSign(t, "waits", "en"), waits);
});

void test("the CVs' sign waits for no list of applications", () => {
  const pages = [
    { id: "cv", label: "CVs" },
    { id: "applications", label: "Applications" },
  ] as const;
  const cv = importSign(t, "waits", "en");
  const early = withSigns(t, pages, { cv, jobs: undefined });
  assert.deepEqual(early.pages, [{ ...pages[0], sign: cv }, pages[1]]);
  assert.equal(early.waits, "Your CV import waits for you");
  const sign = { kind: "count", count: "1", words: "1 application needs you" } as const;
  const jobs = { signs: { applications: { sign } }, words: sign.words };
  const later = withSigns(t, pages, { cv, jobs });
  assert.deepEqual(later.pages, [
    { ...pages[0], sign: cv },
    { ...pages[1], sign },
  ]);
  assert.equal(later.waits, "1 application needs you, Your CV import waits for you");
  assert.deepEqual(withSigns(t, pages, { cv: undefined, jobs: undefined }), {
    pages,
    waits: undefined,
  });
});

const EARLIER = "2026-12-25T08:00:00.000Z";
const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const SIDE = "claude-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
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
const tool = (
  id: "claude" | "grok" | "pi",
  state: ProviderOverview["state"],
  path: string | null = null,
): KnownEntry => ({
  kind: "tool",
  checkedAt: EARLIER,
  overview: {
    id,
    state,
    version: "",
    binaryPath: path,
    foundIn: path === null ? null : "configured",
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

void test("a set file that is not there is warned about, and an answer about another says nothing", () => {
  const moved: Settings = { ...CLAUDE, tools: { claude: { path: "/another/claude" } } };
  assert.equal(agentTrouble(moved, [tool("claude", "missing", "/another/claude")])?.why, "missing");
  assert.equal(agentTrouble(moved, [tool("claude", "missing", "/made/up/claude")]), undefined);
  assert.equal(agentTrouble(moved, [tool("claude", "missing")]), undefined);
  assert.equal(agentTrouble({ ...CODEX, codexPath: "/another" }, [codex("missing")]), undefined);
});

void test("a run the tool refused is warned about, for the setup it ran with alone", () => {
  const refused: KnownEntry = { kind: "refused", provider: "claude", why: "signedOut" };
  assert.equal(agentTrouble(CLAUDE, [refused])?.why, "signedOut");
  assert.equal(agentTrouble(CLAUDE, [{ ...refused, account: SIDE }]), undefined);
  assert.equal(agentTrouble(CODEX, [refused]), undefined);
});

const refused = (vendor: string): KnownEntry => ({
  kind: "refused",
  provider: "pi",
  vendor,
  why: "signedOut",
});

void test("a missing key marks the default only where its model needs that company's key", () => {
  const pi: Settings = { ...CODEX, piModel: "mistral/plain" };
  assert.equal(agentTrouble(pi, [refused("openai")]), undefined);
  assert.equal(agentTrouble(pi, [refused("openai"), refused("mistral")])?.why, "signedOut");
});
