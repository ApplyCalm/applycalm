// What the providers' list, its header and a provider's page say while a check runs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { lastCodex, lastTool } from "../../../../src/renderer/settings/providers/last-answers.ts";
import {
  type Checked,
  codexState,
  headerState,
  newestCheck,
  rowKey,
  rowsOf,
  toolState,
} from "../../../../src/renderer/settings/providers/provider-rows.ts";
import { codexVersion } from "../../../../src/renderer/settings/providers/provider-status.ts";
import type { ToolModels } from "../../../../src/renderer/settings/providers/tool-models.ts";
import type { KnownProviders } from "../../../../src/shared/known-providers.ts";
import type { CodexOverview } from "../../../../src/shared/settings-info.ts";
import { codex, EARLIER, tool } from "../../../provider-fixtures.ts";

const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const SHOP = "claude-00000000-0000-4000-8000-000000000001";
const NOW = "2026-12-25T09:00:00.000Z";
const LATER = "2026-12-25T09:30:00.000Z";

const lastOf = (known: KnownProviders): Checked["last"] => ({
  toolOf: (id) => lastTool(known, id, ""),
  codexOf: (key) => lastCodex(known, key === "codex" ? null : key, { path: "", model: "" }),
});

const checking = (known: KnownProviders, given: Partial<Checked> = {}): Checked => ({
  read: "checking",
  last: lastOf(known),
  codex: "loading",
  accounts: { list: [], inUse: null, views: {}, own: undefined, holder: undefined },
  notices: {},
  signingIn: undefined,
  signingOut: undefined,
  ...given,
});
const said = (props: Checked) =>
  Object.fromEntries(rowsOf(props).map((row) => [rowKey(row), row.status]));

void test("a last answer that a tool did not answer is one to check, in the list and on its page", () => {
  const props = checking([
    { kind: "tool", overview: tool("opencode", { state: "error" }), checkedAt: EARLIER },
    { kind: "tool", overview: tool("grok"), checkedAt: EARLIER },
    { kind: "codex", account: null, overview: { ...codex, state: "error" } },
  ]);
  assert.equal(toolState(props, "opencode").status, "checking");
  assert.equal(toolState(props, "opencode").phase, "checking");
  assert.equal(toolState(props, "grok").status, "found");
  assert.equal(codexState(props, "codex").view, "loading");
  const list = said(props);
  assert.deepEqual(
    [list["codex"], list["opencode"], list["grok"]],
    ["checking", "checking", "found"],
  );
  // Its own new check says it once more.
  const over = {
    ...props,
    read: { providers: [tool("opencode", { state: "error" })], checkedAt: NOW },
  };
  assert.equal(toolState(over, "opencode").status, "error");
});

void test("the header says that old answers are brought up to date, and checks with none known", () => {
  const known: KnownProviders = [{ kind: "tool", overview: tool("grok"), checkedAt: EARLIER }];
  assert.equal(headerState(rowsOf(checking(known))), "updating");
  assert.equal(headerState(rowsOf(checking([]))), "checking");
  const read = { providers: [tool("grok")], checkedAt: NOW };
  assert.equal(headerState(rowsOf(checking([], { read, codex }))), "checked");
});

void test("the header counts an added account's check, and a tool's on a return to the window", () => {
  const read = { providers: [tool("grok")], checkedAt: NOW };
  const accounts = {
    list: [{ id: WORK, name: "Work" }],
    inUse: null,
    views: { [WORK]: "loading" as const },
    own: undefined,
    holder: undefined,
  };
  const known: KnownProviders = [{ kind: "codex", account: WORK, overview: codex }];
  assert.equal(headerState(rowsOf(checking(known, { read, codex, accounts }))), "updating");
  const returned = checking([{ kind: "tool", overview: tool("grok"), checkedAt: NOW }], {
    read,
    codex,
    installations: (id) => ({
      read,
      refreshing: id === "grok",
      asking: id === "grok",
      scanning: true,
      returned: false,
    }),
  });
  assert.equal(headerState(rowsOf(returned)), "updating");
});

void test("the list and a tool's page say the same of its sign-in, each setup its own", () => {
  const read = {
    providers: [tool("claude"), tool("claude", { account: SHOP }), tool("grok")],
    checkedAt: NOW,
  };
  const props = checking([], {
    read,
    codex,
    added: { setups: [{ id: SHOP, name: "Shop" }] },
    models: {
      signIn: (key) =>
        key === "claude"
          ? { said: "ready", asking: false }
          : { ...(key === SHOP ? { said: "signedOut" as const } : {}), asking: false },
    },
  });
  const list = said(props);
  assert.deepEqual([list["claude"], list[SHOP], list["grok"]], ["ready", "signedOut", "found"]);
  assert.equal(toolState(props, "claude").status, "ready");
  assert.equal(toolState(props, "claude", SHOP).status, "signedOut");
  assert.equal(toolState(props, "grok").status, "found");
});

void test("a tool still asked for its sign-in keeps its last answer, and the header says so", () => {
  const read = { providers: [tool("claude"), tool("grok")], checkedAt: NOW };
  const asked = (signIn: ToolModels["signIn"]) => checking([], { read, codex, models: { signIn } });
  const again = asked((key) => ({
    ...(key === "claude" ? { said: "ready" as const } : {}),
    asking: key === "claude",
  }));
  assert.deepEqual(
    [toolState(again, "claude").status, toolState(again, "claude").last],
    ["ready", "ready"],
  );
  assert.equal(headerState(rowsOf(again)), "updating");
  // Nothing was known of it, so its first answer is no change to tell a screen reader of.
  const first = asked((key) => ({ asking: key === "grok" }));
  assert.deepEqual(
    [toolState(first, "grok").status, toolState(first, "grok").last],
    ["checking", undefined],
  );
  assert.equal(headerState(rowsOf(first)), "checking");
  assert.equal(headerState(rowsOf(asked(() => ({ said: "ready", asking: false })))), "checked");
});

void test("an account names a program only once its own check read one", () => {
  const read = { providers: [tool("codex")], checkedAt: NOW };
  const paths = (view: "loading" | "failed" | CodexOverview) => {
    const list = [{ id: WORK, name: "Work" }];
    const accounts = { list, inUse: null, views: { [WORK]: view }, own: undefined };
    const props = checking([], {
      read,
      codex: "loading",
      accounts: { ...accounts, holder: undefined },
    });
    return Object.fromEntries(rowsOf(props).map((row) => [rowKey(row), row.path]));
  };
  assert.equal(paths("loading")[WORK], null);
  assert.equal(paths("failed")[WORK], null);
  assert.equal(paths({ ...codex, binaryPath: null })[WORK], null);
  assert.equal(paths({ ...codex, binaryPath: "/made/up/work" })[WORK], "/made/up/work");
  assert.equal(paths("loading")["codex"], "/made/up/codex");
});

void test("the header's time is that of the newest answer", () => {
  const read = { providers: [tool("grok")], checkedAt: NOW };
  assert.equal(newestCheck(checking([]))?.toISOString(), undefined);
  assert.equal(newestCheck(checking([], { read, codex }))?.toISOString(), NOW);
  const later = checking([], { read, codex: { ...codex, checkedAt: LATER } });
  assert.equal(newestCheck(later)?.toISOString(), LATER);
});

void test("an added setup has a row after its provider's, with its name, colors and own check", () => {
  const overview = {
    providers: [tool("claude"), tool("claude", { account: SHOP, state: "missing", version: "" })],
    checkedAt: NOW,
  };
  const props = checking([], {
    read: overview,
    codex,
    added: {
      setups: [{ id: SHOP, name: "Shop", colour: "green" }],
      ownColours: { claude: "blue", grok: "red" },
    },
  });
  const rows = rowsOf(props).filter(({ id }) => id === "claude" || id === "grok");
  assert.deepEqual(
    rows.map((each) => [rowKey(each), each.account?.name, each.colour, each.status]),
    [
      ["claude", undefined, "blue", "found"],
      [SHOP, "Shop", "green", "missing"],
      // A provider with one setup needs no color to tell it from others.
      ["grok", undefined, undefined, "missing"],
    ],
  );
});

void test("an added setup shows its own last answer, which counts for the header's time", () => {
  const props = checking(
    [
      { kind: "tool", overview: tool("claude"), checkedAt: EARLIER },
      {
        kind: "tool",
        overview: tool("claude", { account: SHOP, version: "9.9" }),
        checkedAt: LATER,
      },
    ],
    { added: { setups: [{ id: SHOP, name: "Shop" }] } },
  );
  assert.equal(toolState(props, "claude", SHOP).provider.version, "9.9");
  assert.equal(toolState(props, "claude").provider.version, "1.2.3");
  assert.deepEqual(newestCheck(props), new Date(LATER));
});

void test("a Codex account shows no version of the person's own Codex", () => {
  const list = [{ id: WORK, name: "Work", tool: { path: "/made/up/other" } }];
  const versions = (view: Checked["codex"]) => {
    const accounts = { ...checking([]).accounts, list, views: { [WORK]: view } };
    const props = checking([], { read: { providers: [tool("codex")], checkedAt: NOW }, accounts });
    return rowsOf(props).flatMap(({ id, version }) => (id === "codex" ? [version] : []));
  };
  assert.deepEqual(versions("loading"), ["1.2.3", ""]);
  assert.deepEqual(versions("failed"), ["1.2.3", ""]);
  assert.deepEqual(versions({ ...codex, version: "9.8.7" }), ["1.2.3", "9.8.7"]);
  // Its page's header.
  assert.equal(codexVersion("failed", "1.2.3", WORK), "");
  assert.equal(codexVersion("failed", "1.2.3", undefined), "1.2.3");
});
