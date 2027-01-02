// The last answers of the providers' checks, kept in a file, on made-up tools in a temporary folder.
import assert from "node:assert/strict";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { toolSecrets } from "../../src/main/tool-secrets.ts";
import { codexEntry, signOutTold, toolTold } from "../../src/main/known-entries.ts";
import { knownProviders } from "../../src/main/known-providers.ts";
import { stampIn } from "../../src/main/known-stamps.ts";
import type { CodexOverview } from "../../src/shared/settings-info.ts";
import { keptMode } from "../../../../packages/core/tests/kept-mode.ts";
import { codex } from "../provider-fixtures.ts";
import { WORK, SIDE, computer, tool, grok, names } from "./known-computer.ts";
import { toolsOf } from "./tools-of.ts";

void test("the next start knows what the last checks said, each as its own check ended", () => {
  const { start, file, failures } = computer("next-start");
  const first = start();
  const heard: number[] = [];
  const stop = first.hear((known) => heard.push(known.length));
  assert.deepEqual(first.now(), []);
  toolTold(first, "grok")(tool("grok"));
  first.asking("grok")(grok);
  first.asking("codex")(codexEntry(null, codex));
  first.asking("codex", WORK)(codexEntry(WORK, { ...codex, state: "signedOut" }));
  assert.deepEqual(heard, [1, 2, 3, 4]);
  stop();
  toolTold(first, "claude")(tool("claude"));
  assert.equal(heard.length, 4);
  const second = start();
  assert.deepEqual(second.now(), first.now());
  assert.deepEqual(names(second), [
    "tool grok",
    "models grok",
    "codex own",
    `codex ${WORK}`,
    "tool claude",
  ]);
  assert.equal(statSync(file).mode & 0o777, keptMode(0o600));
  assert.deepEqual(failures, []);
});

const reversed = (text: string) => text.split("").toReversed().join("");

void test("a folder saved as a locked value is in no file of the data folder", async () => {
  const { place, file, homes, change } = computer("locked-folder");
  const secrets = toolSecrets(join(place.data, "provider-secrets.json"), {
    available: () => true,
    there: async () => true,
    encrypt: reversed,
    decrypt: reversed,
  });
  const folders = { claude: "CLAUDE_CONFIG_DIR", codex: "CODEX_HOME" } as const;
  for (const provider of ["claude", "codex"] as const)
    await secrets.set(provider, { [folders[provider]]: secrets.encrypt(homes.side) });
  change({
    codexAccounts: [],
    tools: {
      claude: { variables: [{ name: folders.claude, sensitive: true }] },
      codex: { variables: [{ name: folders.codex, sensitive: true }] },
    },
  });
  const tools = toolsOf({ CODEX_HOME: homes.own }, place.settings, secrets);
  assert.equal(tools.placed("claude")["CLAUDE_CONFIG_DIR"], homes.side);
  const start = () =>
    knownProviders({
      file,
      stampOf: stampIn({ ...place, tools }),
      failed: (error) => assert.fail(String(error)),
      quitting: new AbortController().signal,
    });
  const store = start();
  store.asking("codex")(codexEntry(null, codex));
  toolTold(store, "claude")(tool("claude"));
  assert.deepEqual(names(start()), ["codex own", "tool claude"]);
  for (const entry of readdirSync(place.data, { recursive: true, withFileTypes: true }))
    if (entry.isFile())
      assert.equal(
        readFileSync(join(entry.parentPath, entry.name), "utf8").includes(homes.side),
        false,
      );
});

void test("the file holds no email, no plan and no id of a sign-in", () => {
  const { start, file } = computer("private");
  const seen: CodexOverview = {
    ...codex,
    defaultId: "11111111-2222-4333-8444-555555555555",
    details: { email: "rana.work@example.com", plan: "business" },
  };
  const store = start();
  store.asking("codex")(codexEntry(null, seen));
  const text = readFileSync(file, "utf8");
  assert.match(text, /"accountKind":"chatgpt"/);
  assert.doesNotMatch(text, /rana|business|details|defaultId|11111111/);
  assert.doesNotMatch(JSON.stringify(store.now()), /rana|business|details|defaultId/);
});

void test("an answer about another version, path or home of a tool is dropped", () => {
  const { start, plant, bin, place, change, homes } = computer("stale");
  const store = start();
  const learn = () => {
    toolTold(store, "grok")(tool("grok"));
    store.asking("grok")(grok);
    toolTold(store, "claude")(tool("claude"));
    store.asking("codex")(codexEntry(null, codex));
  };
  learn();
  // A new version in place of the old file.
  plant("grok", "echo 1.2.4 with more in it");
  assert.deepEqual(names(start()), ["tool claude", "codex own"]);
  learn();
  // The same bytes written again, as an update to a wrapper of the same length is.
  utimesSync(join(bin, "grok"), new Date(1_000_000), new Date(1_000_000));
  assert.deepEqual(names(start()), ["tool claude", "codex own"]);
  // A tool that is gone, and the link of its name to another file.
  unlinkSync(join(bin, "claude"));
  assert.deepEqual(names(start()), ["codex own"]);
  symlinkSync(join(bin, "grok"), join(bin, "claude"));
  assert.deepEqual(names(start()), ["codex own"]);
  // Another Codex path, as the person sets it, and then another home.
  change({ codexPath: join(bin, "grok") });
  assert.deepEqual(names(start()), []);
  change({ codexPath: "" });
  assert.deepEqual(names(start()), ["codex own"]);
  const moved = { ...place, tools: toolsOf({ CODEX_HOME: homes.side }) };
  const elsewhere = knownProviders({
    file: join(place.data, "provider-status.json"),
    stampOf: stampIn(moved),
    failed: (error) => assert.fail(String(error)),
    quitting: new AbortController().signal,
  });
  assert.deepEqual(names(elsewhere), []);
});

void test("a missing tool is known as missing until it is there", () => {
  const { start, plant } = computer("missing");
  const store = start();
  toolTold(
    store,
    "kiro",
  )({ ...tool("kiro", ""), state: "missing", binaryPath: null, foundIn: null });
  assert.deepEqual(names(start()), ["tool kiro"]);
  plant("kiro-cli");
  assert.deepEqual(names(start()), []);
});

void test("another version behind the same file takes the models of the old one along", () => {
  const { start } = computer("wrapper");
  const store = start();
  toolTold(store, "grok")(tool("grok"));
  store.asking("grok")(grok);
  toolTold(store, "grok")(tool("grok"));
  assert.deepEqual(names(store), ["tool grok", "models grok"]);
  toolTold(store, "grok")(tool("grok", "2.0.0"));
  assert.deepEqual(names(store), ["tool grok"]);
});

void test("another version of one tool leaves the models of another behind the same file", () => {
  const { start, plant, bin } = computer("one-launcher");
  // A version manager such as mise puts the name of each tool on one launcher of its own.
  plant("launcher");
  for (const name of ["claude", "grok"]) {
    unlinkSync(join(bin, name));
    symlinkSync(join(bin, "launcher"), join(bin, name));
  }
  const store = start();
  toolTold(store, "grok")(tool("grok", "1.0.1"));
  store.asking("grok")(grok);
  toolTold(store, "claude")(tool("claude", "2.9.9"));
  assert.deepEqual(names(store), ["tool grok", "models grok", "tool claude"]);
});

void test("a list read before the version check of an upgraded tool stays", () => {
  const { start } = computer("upgraded");
  const old = start();
  toolTold(old, "grok")(tool("grok"));
  old.asking("grok")(grok);
  // The next start asks the tool for its models and its version at once, and the models come first.
  const store = start();
  const versionTold = toolTold(store, "grok");
  const models = [{ id: "grok/new", name: "New" }];
  store.asking("grok")({ ...grok, catalog: { state: "models", models } });
  versionTold(tool("grok", "2.0.0"));
  assert.deepEqual(names(store), ["tool grok", "models grok"]);
  assert.match(JSON.stringify(store.now()), /grok\/new/);
  // Models from before that check are the old version's once the next check finds another one.
  toolTold(store, "grok")(tool("grok", "3.0.0"));
  assert.deepEqual(names(store), ["tool grok"]);
});

void test("models read before a check began that finds another version are the old one's", () => {
  const { start } = computer("read-before");
  const store = start();
  toolTold(store, "grok")(tool("grok"));
  // The agent menu reads these with no version check, and the tool is upgraded after.
  store.asking("grok")(grok);
  toolTold(start(), "grok")(tool("grok", "2.0.0"));
  assert.deepEqual(names(start()), ["tool grok"]);
  toolTold(store, "grok")(tool("grok", "2.0.0"));
  assert.deepEqual(names(store), ["tool grok"]);
});

void test("models a new program file gave stay when its version is checked later", () => {
  const { start, plant } = computer("new-file");
  const store = start();
  toolTold(store, "grok")(tool("grok"));
  plant("grok", "echo another 2.0.0");
  store.asking("grok")(grok);
  toolTold(store, "grok")(tool("grok", "2.0.0"));
  assert.deepEqual(names(store), ["models grok", "tool grok"]);
});

void test("an account's check that finds another Codex takes the other accounts' answers along", () => {
  const { start } = computer("codex-upgraded");
  const store = start();
  toolTold(store, "codex")(tool("codex"));
  store.asking("codex", null)(codexEntry(null, codex));
  store.asking("codex", WORK)(codexEntry(WORK, codex));
  assert.deepEqual(names(store), ["tool codex", "codex own", `codex ${WORK}`]);
  // The agent menu asks the person's own Codex alone, behind the same file.
  const next = start();
  next.asking("codex", null)(codexEntry(null, { ...codex, version: "2.0.0" }));
  assert.deepEqual(names(next), ["tool codex", "codex own"]);
  // Its answer is the new version's, so the version check of a later visit leaves it.
  toolTold(next, "codex")(tool("codex", "2.0.0"));
  assert.deepEqual(names(next), ["tool codex", "codex own"]);
});

void test("a check that could not read the version drops nothing, and forgets no version", () => {
  const { start } = computer("no-version");
  const store = start();
  toolTold(store, "grok")(tool("grok"));
  store.asking("grok")(grok);
  const silent = { ...tool("grok", ""), state: "error" } as const;
  toolTold(store, "grok")(silent);
  assert.deepEqual(names(store), ["tool grok", "models grok"]);
  toolTold(store, "grok")(tool("grok"));
  assert.deepEqual(names(store), ["tool grok", "models grok"]);
  toolTold(store, "grok")(silent);
  toolTold(start(), "grok")(tool("grok", "2.0.0"));
  assert.deepEqual(names(start()), ["tool grok"]);
});

void test("Pi's answers on Windows are about the file Node runs, which an update writes anew", () => {
  const { place, bin } = computer("windows-pi");
  const dist = join(bin, "node_modules", "@earendil-works", "pi-coding-agent", "dist", "bundle");
  mkdirSync(dist, { recursive: true });
  for (const file of [join(bin, "pi.cmd"), join(bin, "node.exe"), join(dist, "cli.js")])
    writeFileSync(file, "one");
  const roots = { ...place.searchRoots, pathDirs: [bin], platform: "win32" } as const;
  const store = knownProviders({
    file: join(bin, "known.json"),
    stampOf: stampIn({ ...place, searchRoots: roots }),
    failed: (error) => assert.fail(String(error)),
    quitting: new AbortController().signal,
  });
  store.asking("pi")({ kind: "pi", models: [] });
  assert.deepEqual(names(store), ["pi"]);
  writeFileSync(join(dist, "cli.js"), "another");
  assert.deepEqual(names(store), []);
});

for (const [id, variable] of [
  ["claude", "CLAUDE_CONFIG_DIR"],
  ["grok", "GROK_HOME"],
  ["kiro", "HOME"],
  ["antigravity", "LOCALAPPDATA"],
] as const)
  void test(`another ${variable} is another home of ${id}`, () => {
    const { place, homes, plant } = computer(`folder-${id}`);
    plant({ claude: "claude", grok: "grok", kiro: "kiro-cli", antigravity: "agy" }[id]);
    const at = (home: string) =>
      knownProviders({
        file: join(place.data, "provider-status.json"),
        stampOf: stampIn({ ...place, tools: toolsOf({ [variable]: home }) }),
        failed: (error) => assert.fail(String(error)),
        quitting: new AbortController().signal,
      });
    const store = at(homes.work);
    store.asking(id)({ ...grok, provider: id });
    assert.deepEqual(names(at(homes.work)), [`models ${id}`]);
    assert.deepEqual(names(at(homes.side)), []);
  });

void test("the check that ends a sign-out is about the Codex the sign-out began with", async () => {
  const { start, plant } = computer("sign-out");
  const store = start();
  const overview: CodexOverview = { ...codex, state: "signedOut", signedIn: false };
  const ended = { kind: "signedOut", overview } as const;
  assert.equal(await signOutTold(store, null, () => Promise.resolve(ended)), ended);
  assert.deepEqual(names(store), ["codex own"]);
  // Its own sign-out comes between, and the check that follows that one counts.
  await signOutTold(store, null, async () => {
    store.signInChanged("codex", null, "signedOut");
    return ended;
  });
  assert.deepEqual(names(store), ["codex own"]);
  await signOutTold(store, null, () => {
    plant("codex", "echo another Codex by now");
    return Promise.resolve(ended);
  });
  assert.deepEqual(names(store), []);
});

void test("a check the tool changed under, or the quit cut short, teaches nothing", () => {
  const { start, plant, quitting } = computer("under-way");
  const store = start();
  const told = toolTold(store, "grok");
  plant("grok", "echo another version by now");
  told(tool("grok"));
  assert.deepEqual(names(store), []);
  // What was known of the tool before goes too, and the page hears of it.
  toolTold(store, "grok")(tool("grok"));
  const heard: number[] = [];
  store.hear((known) => heard.push(known.length));
  const cut = toolTold(store, "grok");
  plant("grok", "echo a third version, longer than the others");
  cut(tool("grok"));
  assert.deepEqual(heard, [0]);
  const late = toolTold(store, "grok");
  quitting.abort();
  late({ ...tool("grok"), state: "error" });
  assert.deepEqual(names(store), []);
});

void test("a sign-in or a sign-out drops what was read of that home alone", () => {
  const { start, homes, change } = computer("signed-in");
  const store = start();
  const learn = () => {
    toolTold(store, "codex")(tool("codex"));
    toolTold(store, "grok")(tool("grok"));
    store.asking("grok")(grok);
    for (const account of [null, WORK, SIDE])
      store.asking("codex", account)(codexEntry(account, codex));
  };
  learn();
  store.signInChanged("grok");
  assert.deepEqual(names(store), [
    "tool codex",
    "tool grok",
    "codex own",
    `codex ${WORK}`,
    `codex ${SIDE}`,
  ]);
  store.signInChanged("codex", WORK);
  assert.deepEqual(names(store), ["tool codex", "tool grok", "codex own", `codex ${SIDE}`]);
  // Side now names the default Codex folder through a link, so both hold one sign-in.
  symlinkSync(homes.own, join(homes.side, "link"));
  change({ codexAccounts: [{ id: SIDE, name: "Side", home: join(homes.side, "link") }] });
  store.asking("codex", SIDE)(codexEntry(SIDE, codex));
  store.signInChanged("codex");
  assert.deepEqual(names(store), ["tool codex", "tool grok"]);
});

void test("a sign-in changed since a check began leaves what that says of the tool alone", () => {
  const { start } = computer("version-meanwhile");
  const store = start();
  const [version, models] = [toolTold(store, "grok"), store.asking("grok")];
  store.signInChanged("grok", null, "signedOut");
  version(tool("grok"));
  models(grok);
  assert.deepEqual(names(store), ["tool grok"]);
});

void test("a sign-in counts for each setup in its folder, whatever is typed for either", () => {
  const { start, change } = computer("typed-apart");
  const id = "grok-0d8f2a6e-5b1c-4f7a-9e3d-000000000001";
  change({ setups: [{ id, name: "Side", tool: { args: "--made-up" } }] });
  const store = start();
  store.asking("grok")(grok);
  store.asking("grok", id)({ ...grok, account: id });
  assert.equal(names(store).length, 2);
  store.signInChanged("grok");
  assert.deepEqual(names(store), []);
});

void test("a removed account leaves the file", () => {
  const { start, file, change } = computer("removed");
  const store = start();
  store.asking("codex", WORK)(codexEntry(WORK, codex));
  store.asking("codex", SIDE)(codexEntry(SIDE, codex));
  change({ codexAccounts: [] });
  store.accountGone(WORK);
  assert.deepEqual(names(store), []);
  assert.doesNotMatch(readFileSync(file, "utf8"), new RegExp(`${WORK}|${SIDE}`));
});

void test("an account that stays keeps its answer as another is removed", () => {
  const { start, file, homes, change } = computer("removed-one");
  const store = start();
  store.asking("codex", WORK)(codexEntry(WORK, codex));
  store.asking("codex", SIDE)(codexEntry(SIDE, codex));
  change({ codexAccounts: [{ id: SIDE, name: "Side", home: homes.side }] });
  store.accountGone(WORK);
  assert.deepEqual(names(store), [`codex ${SIDE}`]);
  assert.doesNotMatch(readFileSync(file, "utf8"), new RegExp(WORK));
  assert.deepEqual(names(start()), [`codex ${SIDE}`]);
});

void test("a damaged file is no answer, and one that cannot be written is reported", () => {
  const { start, file, failures, place } = computer("damaged");
  for (const text of ["", "{", '{"version":2,"kept":[]}', '{"version":1,"kept":[{"entry":1}]}']) {
    writeFileSync(file, text);
    assert.deepEqual(start().now(), []);
  }
  assert.deepEqual(failures, []);
  toolTold(start(), "grok")(tool("grok"));
  assert.deepEqual(names(start()), ["tool grok"]);
  assert.ok(!readdirSync(place.data).includes("provider-status.json.next"));
  rmSync(file);
  mkdirSync(file);
  const store = start();
  assert.equal(failures.length, 1);
  toolTold(store, "grok")(tool("grok"));
  assert.equal(failures.length, 2);
  assert.deepEqual(names(store), ["tool grok"]);
});
