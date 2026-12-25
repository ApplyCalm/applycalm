// What Settings shows of a provider until its check answers: the last answer that still fits.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  detailsKept,
  lastCodex,
  lastTool,
  toolRead,
} from "../../../../src/renderer/settings/providers/last-answers.ts";
import type { KnownProviders } from "../../../../src/shared/known-providers.ts";
import type { ProviderId, ProviderOverview } from "../../../../src/shared/providers.ts";
import type { CodexOverview } from "../../../../src/shared/settings-info.ts";

const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const EARLIER = "2026-12-25T08:00:00.000Z";
const NOW = "2026-12-25T09:00:00.000Z";

const tool = (id: ProviderId, given: Partial<ProviderOverview> = {}): ProviderOverview => ({
  id,
  state: "found",
  version: "1.2.3",
  binaryPath: `/made/up/${id}`,
  foundIn: "path",
  desktopApp: false,
  installable: true,
  ...given,
});
const codex: CodexOverview = {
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
const known: KnownProviders = [
  { kind: "tool", overview: tool("grok"), checkedAt: EARLIER },
  { kind: "tool", overview: tool("codex"), checkedAt: EARLIER },
  { kind: "codex", account: null, overview: codex },
  { kind: "codex", account: WORK, overview: { ...codex, state: "signedOut" } },
];

void test("a tool shows its last answer while the check runs, and its own new one before the rest", () => {
  const last = lastTool(known, "grok", "");
  assert.deepEqual(toolRead("checking", last), {
    providers: [tool("grok")],
    checkedAt: EARLIER,
  });
  // The check of every tool ended before, and this tool's own check has answered again since.
  const all = { providers: [tool("grok", { version: "1.2.2" })], checkedAt: EARLIER };
  const newer = { overview: tool("grok"), checkedAt: NOW };
  assert.deepEqual(toolRead(all, newer), { providers: [tool("grok")], checkedAt: NOW });
});

void test("a tool nobody has checked says so, and a check that failed hides the last answer", () => {
  assert.equal(toolRead("checking", lastTool(known, "claude", "")), "checking");
  assert.equal(toolRead("failed", lastTool(known, "grok", "")), "failed");
});

void test("a Codex found elsewhere than the saved path is not the one the page shows", () => {
  assert.equal(lastTool(known, "codex", "")?.overview.binaryPath, "/made/up/codex");
  assert.equal(lastTool(known, "codex", "/another/codex"), undefined);
  assert.equal(lastTool(known, "grok", "")?.overview.id, "grok");
  assert.equal(lastTool(known, "grok", "/another/grok"), undefined);
  const set: KnownProviders = [
    {
      kind: "tool",
      overview: tool("codex", { foundIn: "configured", binaryPath: "/another/codex" }),
      checkedAt: EARLIER,
    },
  ];
  assert.equal(lastTool(set, "codex", "/another/codex")?.overview.foundIn, "configured");
  assert.equal(lastTool(set, "codex", ""), undefined);
});

void test("each Codex account has its own last check, which fits the saved path and model", () => {
  const saved = { path: "", model: "" };
  assert.equal(lastCodex(known, null, saved)?.state, "ready");
  assert.equal(lastCodex(known, WORK, saved)?.state, "signedOut");
  assert.equal(lastCodex(known, "codex-of-nobody", saved), undefined);
  assert.equal(lastCodex(known, null, { path: "/another/codex", model: "" }), undefined);
  // A model picked since the check is the one Codex runs, as the next check says too.
  const picked = lastCodex(known, null, { path: "", model: "other" });
  assert.deepEqual([picked?.selectedModel, picked?.activeModel], ["other", "other"]);
});

const shows = () => true;

void test("an email shown before stays through the next check, and goes when the person hides it", () => {
  const details = { email: "rana.work@example.com", plan: "pro" } as const;
  const first = detailsKept({}, { codex: { ...codex, details }, [WORK]: "loading" }, shows);
  assert.deepEqual(first, { codex: details });
  assert.equal(detailsKept(first, { codex: "loading" }, shows), first);
  assert.equal(detailsKept(first, { codex: { ...codex, details } }, shows), first);
  assert.deepEqual(
    detailsKept(first, { codex: "loading" }, () => false),
    {},
  );
  // An answer that gives none has the last word.
  assert.deepEqual(detailsKept(first, { codex }, shows), {});
});
