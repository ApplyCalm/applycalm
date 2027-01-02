import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ownTools } from "../../src/main/own-tools.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";
import { SecretUnreadable, toolSecrets } from "../../src/main/tool-secrets.ts";
import { checkTool, saveTool, type ToolSetupServices } from "../../src/main/tool-setup.ts";
import { encryptionByFile } from "../../src/main/test-run.ts";
import { showsDetails } from "../../src/shared/settings.ts";
import { tempFolder } from "../temp-folder.ts";

function computer() {
  const data = tempFolder("tool-setup");
  const file = join(data, "settings.json");
  const keeper = settingsKeeper(file, { language: "en", appearance: "system" });
  const secrets = toolSecrets(join(data, "provider-secrets.json"), encryptionByFile(data));
  const told: string[] = [];
  const services: ToolSetupServices = {
    data,
    searchRoots: { pathDirs: [], home: data, appDirs: [], platform: "darwin" },
    settings: keeper.current,
    editSettings: keeper.edit,
    secrets,
    // Without a named folder the app asks Windows for the real profile, and so for the person's Codex.
    tools: ownTools({
      env: { HOME: data, CODEX_HOME: join(data, ".codex") },
      settings: keeper.current,
      secrets,
    }),
    cliCatalog: { setAnew: (provider) => void told.push(`anew ${provider}`) },
    signInChanged: async (provider, account) =>
      void told.push(["account", provider, account].filter(Boolean).join(" ")),
  };
  return { data, file, services, told };
}

const editSettings = () => Promise.reject(new Error("The disk is full"));
const TOKEN = { name: "ANTHROPIC_AUTH_TOKEN", sensitive: true };

void test("a sensitive value reaches the tool, and neither the settings nor the answer has it", async () => {
  const { data, file, services, told } = computer();
  const plain = { name: "ANTHROPIC_BASE_URL", sensitive: false, value: "https://ai.example.com" };
  const saved = await saveTool(services, {
    provider: "claude",
    variables: [{ ...TOKEN, value: "made-up-token" }, plain],
  });
  assert.ok(saved.kind === "saved");
  assert.deepEqual(saved.settings.tools?.claude, { variables: [TOKEN, plain] });
  for (const kept of [file, join(data, "provider-secrets.json")])
    assert.equal(readFileSync(kept, "utf8").includes("made-up-token"), false);
  assert.deepEqual(services.tools.typed("claude").variables, {
    ANTHROPIC_AUTH_TOKEN: "made-up-token",
    ANTHROPIC_BASE_URL: "https://ai.example.com",
  });
  assert.deepEqual(told, ["anew claude", "account claude"]);
});

void test("a typed model is saved with no new check of the tool or its account", async () => {
  const { services, told } = computer();
  const models = [{ id: "claude/made-up" }];
  const saved = await saveTool(services, { provider: "claude", models });
  assert.ok(saved.kind === "saved");
  assert.deepEqual(saved.settings.tools?.claude, { models });
  assert.deepEqual(told, []);
  await saveTool(services, { provider: "claude", models: [], path: "/made-up/claude" });
  assert.deepEqual(told, ["anew claude"]);
});

void test("a typed model taken away leaves no level behind, and the others keep theirs", async () => {
  const { file, services } = computer();
  const level = { effort: "high", serviceTier: null };
  const [mine, opus] = [{ id: "claude/made-up" }, { id: "claude/other" }];
  await services.editSettings((settings) => ({
    ...settings,
    tools: { claude: { models: [mine, opus] } },
    levels: { "claude claude/made-up": level, "claude claude/other": level },
  }));
  await saveTool(services, { provider: "claude", models: [opus] });
  assert.deepEqual(services.settings().levels, { "claude claude/other": level });
  await saveTool(services, { provider: "claude", models: [] });
  assert.equal(services.settings().levels, undefined);
  assert.equal(readFileSync(file, "utf8").includes("made-up"), false);
});

void test("a sensitive variable sent with no value keeps its own, and one taken away loses it", async () => {
  const { services } = computer();
  const { secrets, tools } = services;
  await saveTool(services, { provider: "grok", variables: [{ ...TOKEN, value: "first" }] });
  await saveTool(services, {
    provider: "grok",
    variables: [TOKEN, { name: "OTHER", sensitive: true, value: "second" }],
  });
  assert.deepEqual(tools.typed("grok").variables, { [TOKEN.name]: "first", OTHER: "second" });
  await saveTool(services, { provider: "grok", variables: [] });
  assert.deepEqual(secrets.of("grok"), {});
  assert.equal(services.settings().tools, undefined);
});

void test("where nothing encrypts, a sensitive value is refused and nothing is saved", async () => {
  const { data, services, told } = computer();
  writeFileSync(join(data, "no-encryption"), "");
  const variables = [{ ...TOKEN, value: "made-up-token" }];
  const refused = await saveTool(services, { provider: "claude", args: "--chrome", variables });
  assert.deepEqual(refused, { kind: "noEncryption" });
  assert.equal(services.settings().tools, undefined);
  assert.equal(existsSync(join(data, "provider-secrets.json")), false);
  assert.deepEqual(told, []);
  assert.equal((await checkTool(services, "claude")).encrypts, false);
});

void test("a path too long once ~ is written out is refused, and one that just fits is saved", async () => {
  const { services } = computer();
  const { home } = services.searchRoots;
  const fits = `~/${"a".repeat(1024 - home.length - 1)}`;
  for (const field of ["path", "home"] as const) {
    const before = services.settings();
    const change = { provider: "claude", [field]: ` ${fits}a` } as const;
    assert.deepEqual(await saveTool(services, change), { kind: "tooLong" });
    assert.equal(services.settings(), before);
    assert.equal((await saveTool(services, { ...change, [field]: fits })).kind, "saved");
    assert.equal(services.settings().tools?.claude?.[field]?.length, 1024);
  }
});

void test("settings that can't be saved leave the values as they were", async () => {
  const { services } = computer();
  await saveTool(services, { provider: "pi", variables: [{ ...TOKEN, value: "first" }] });
  const variables = [{ ...TOKEN, value: "second" }];
  await assert.rejects(
    saveTool({ ...services, editSettings }, { provider: "pi", variables }),
    /disk/,
  );
  assert.equal(services.tools.typed("pi").variables[TOKEN.name], "first");
});

void test("a start under way with a save has all of the save or nothing of it", async () => {
  const { services } = computer();
  const { tools } = services;
  const values = () => tools.now().typed("pi").variables;
  await saveTool(services, { provider: "pi", variables: [{ ...TOKEN, value: "first" }] });
  const seen: ReturnType<typeof values>[] = [];
  const change = {
    provider: "pi",
    variables: [
      { ...TOKEN, value: "second" },
      { name: "BASE_URL", sensitive: false, value: "https://ai.example.com" },
    ],
  } as const;
  const failing = async () => {
    seen.push(values());
    return editSettings();
  };
  await assert.rejects(saveTool({ ...services, editSettings: failing }, change), /disk/);
  await saveTool(
    {
      ...services,
      editSettings: (apply, stands) => {
        seen.push(values());
        return services.editSettings(apply, () => {
          stands?.();
          seen.push(values());
        });
      },
    },
    change,
  );
  const first = { [TOKEN.name]: "first" };
  assert.deepEqual(seen, [
    first,
    first,
    { [TOKEN.name]: "second", BASE_URL: "https://ai.example.com" },
  ]);
});

void test("a locked variable sent with no value is refused where none is saved for it", async () => {
  const { services } = computer();
  const renamed = { name: "OTHER", sensitive: true };
  await saveTool(services, { provider: "pi", variables: [{ ...renamed, value: "typed" }] });
  // The page can still send the name from before a save that was on its way.
  await assert.rejects(saveTool(services, { provider: "pi", variables: [TOKEN] }), /No value/);
  assert.deepEqual(services.tools.typed("pi").variables, { OTHER: "typed" });
});

void test("values nobody can read stop only the provider that has one", async () => {
  const { data, services } = computer();
  await saveTool(services, { provider: "claude", variables: [{ ...TOKEN, value: "kept" }] });
  await saveTool(services, { provider: "grok", args: "--first" });
  const file = join(data, "provider-secrets.json");
  const kept = join(data, "kept.json");
  renameSync(file, kept);
  // A folder in its place can't be read as a file, whoever asks.
  mkdirSync(file);
  const secrets = toolSecrets(file, encryptionByFile(data));
  const tools = ownTools({ env: { HOME: data }, settings: services.settings, secrets });
  const next = { ...services, secrets, tools };
  const now = tools.now();
  assert.deepEqual(now.typed("grok").args, ["--first"]);
  assert.equal(now.mark("grok"), services.tools.mark("grok"));
  assert.notEqual(now.mark("claude"), "");
  assert.throws(() => now.typed("claude"), SecretUnreadable);
  assert.deepEqual((await checkTool(next, "claude")).unreadable, [TOKEN.name]);
  const variables = [{ name: "BASE_URL", sensitive: false, value: "https://ai.example.com" }];
  assert.equal((await saveTool(next, { provider: "grok", variables })).kind, "saved");
  assert.equal((await saveTool(next, { provider: "claude", args: "--chrome" })).kind, "saved");
  // A new value would take the place of every other one, so it waits until the file is back.
  await assert.rejects(
    saveTool(next, { provider: "claude", variables: [{ ...TOKEN, value: "again" }] }),
  );
  rmdirSync(file);
  renameSync(kept, file);
  assert.equal(tools.typed("claude").variables[TOKEN.name], "kept");
});

void test("a value the file could not let go leaves it with the next thing saved", async () => {
  const { data, services } = computer();
  const file = join(data, "provider-secrets.json");
  await saveTool(services, { provider: "claude", variables: [{ ...TOKEN, value: "kept" }] });
  const sealed = services.secrets.of("claude")?.[TOKEN.name] ?? "";
  const blocked: ToolSetupServices = {
    ...services,
    editSettings: async (apply, stand) => {
      const settings = await services.editSettings(apply, stand);
      // The next write of the file fails on a folder that stands where it begins.
      mkdirSync(`${file}.next`);
      return settings;
    },
  };
  const removed = await saveTool(blocked, { provider: "claude", variables: [] });
  assert.equal(removed.kind, "saved");
  assert.equal(readFileSync(file, "utf8").includes(sealed), true);
  rmdirSync(`${file}.next`);
  await saveTool(services, { provider: "grok", args: "--first" });
  assert.equal(readFileSync(file, "utf8").includes(sealed), false);
});

void test("a path changes no account", async () => {
  const { services, told } = computer();
  await saveTool(services, { provider: "claude", path: "~/bin/claude" });
  assert.equal(services.tools.path("claude"), join(services.searchRoots.home, "bin", "claude"));
  assert.deepEqual(told, ["anew claude"]);
  // A reset names every field, and says nothing of an account when its folder and values stay.
  await saveTool(services, { provider: "claude", path: "", home: "", args: "", variables: [] });
  assert.deepEqual(told, ["anew claude", "anew claude"]);
  assert.equal(services.settings().tools, undefined);
});

void test("another folder, argument, value or variable can be another account", async () => {
  const { services, told } = computer();
  const accounts = async (change: Omit<Parameters<typeof saveTool>[1], "provider">) => {
    told.length = 0;
    await saveTool(services, { provider: "claude", ...change });
    return told.filter((line) => line === "account claude").length;
  };
  assert.equal(await accounts({ home: "/made/up/home" }), 1);
  assert.equal(await accounts({ home: "/made/up/home" }), 0);
  assert.equal(await accounts({ variables: [{ ...TOKEN, value: "first" }] }), 1);
  assert.equal(await accounts({ variables: [TOKEN] }), 0);
  assert.equal(await accounts({ variables: [{ ...TOKEN, value: "second" }] }), 1);
  assert.equal(await accounts({ variables: [] }), 1);
  assert.equal(await accounts({ args: "--settings one.json" }), 1);
  assert.equal(await accounts({ args: "--settings one.json" }), 0);
});

void test("what is typed for Codex hides the email and plan of each account it starts with", async () => {
  const { services, told } = computer();
  const work = "codex-00000000-0000-4000-8000-000000000001";
  const shown = async () => {
    await services.editSettings((now) => ({
      ...now,
      ownCodex: { showDetails: true },
      codexAccounts: [{ id: work, name: "Work", showDetails: true }],
    }));
    told.length = 0;
  };
  const asks = () => [null, work].map((account) => showsDetails(services.settings(), account));
  await shown();
  assert.deepEqual(asks(), [true, true]);
  await saveTool(services, {
    provider: "codex",
    args: "-c cli_auth_credentials_store=keyring",
  });
  assert.deepEqual(asks(), [false, false]);
  assert.deepEqual(told, ["account codex", "account codex " + work]);
  await shown();
  // The folder is the person's own Codex's. Each account that was added has its own.
  await saveTool(services, { provider: "codex", home: "/made/up/home" });
  assert.deepEqual(asks(), [false, true]);
  assert.deepEqual(told, ["account codex"]);
});

void test("the check names each field that can't work on this computer", async () => {
  const { data, services } = computer();
  const check = async (change: Parameters<typeof saveTool>[1]) => {
    await saveTool(services, change);
    const { encrypts: _encrypts, ...faults } = await checkTool(services, change.provider);
    return faults;
  };
  const program = join(data, "tool");
  assert.deepEqual(await check({ provider: "kiro", path: program }), {
    path: "noFile",
    unreadable: [],
  });
  writeFileSync(program, "");
  const notRunnable = { path: "notRunnable", unreadable: [] };
  assert.deepEqual(await check({ provider: "kiro", path: program }), notRunnable);
  assert.deepEqual(await check({ provider: "codex", path: program }), notRunnable);
  chmodSync(program, 0o700);
  assert.deepEqual(await check({ provider: "kiro", path: program }), { unreadable: [] });
  assert.equal((await check({ provider: "codex", home: "codex-home" })).home, "notWhole");
  assert.equal((await check({ provider: "codex", home: program })).home, "notFolder");
  const folder = join(data, "home");
  assert.equal((await check({ provider: "codex", home: folder })).home, "noFolder");
  assert.equal((await check({ provider: "claude", home: folder })).home, undefined);
  mkdirSync(folder);
  assert.equal((await check({ provider: "codex", home: folder })).home, undefined);
});

void test("the check names a saved value the system no longer opens", async () => {
  const { data, services } = computer();
  await saveTool(services, { provider: "claude", variables: [{ ...TOKEN, value: "kept" }] });
  assert.deepEqual((await checkTool(services, "claude")).unreadable, []);
  writeFileSync(join(data, "no-encryption"), "");
  assert.deepEqual((await checkTool(services, "claude")).unreadable, [TOKEN.name]);
});
