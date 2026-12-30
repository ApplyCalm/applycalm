// Adds, changes and removes the setups of a provider over real files. Made-up data only.
import { deepEqual, equal, rejects, throws } from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { ownTools } from "../../src/main/own-tools.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";
import { addSetup, changeLook, removeSetup, type SetupServices } from "../../src/main/setups.ts";
import { encryptionByFile } from "../../src/main/test-run.ts";
import { toolSecrets } from "../../src/main/tool-secrets.ts";
import { PROVIDER_IDS, type ProviderId, providerOfKey } from "../../src/shared/providers.ts";
import type { SetupAdd } from "../../src/shared/setup-calls.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { MAX_SETUPS, setupsOf } from "../../src/shared/setups.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-setups-")));
after(() => rmSync(root, { recursive: true, force: true }));
const FIRST: Settings = { language: "en", appearance: "system" };
const LOCKED = { name: "MADE_UP_TOKEN", sensitive: true };

function computer(settings: Settings = FIRST) {
  const data = mkdtempSync(join(root, "data-"));
  const keeper = settingsKeeper(join(data, "settings.json"), settings);
  const secrets = toolSecrets(join(data, "provider-secrets.json"), encryptionByFile(data));
  const gone: string[] = [];
  const services: SetupServices = {
    data,
    searchRoots: { pathDirs: [], home: data, appDirs: [], platform: "darwin" },
    settings: keeper.current,
    editSettings: keeper.edit,
    secrets,
    tools: ownTools({ env: { HOME: data }, settings: keeper.current, secrets }),
    cliCatalog: { setAnew: () => {} },
    signInChanged: () => Promise.resolve(),
    known: { accountGone: (id) => void gone.push(id) },
    failed: (error) => {
      throw error;
    },
  };
  return { data, services, gone };
}

async function added(services: SetupServices, add: SetupAdd): Promise<string> {
  const answer = await addSetup(services, add);
  if (answer.kind !== "added") throw new Error(`not added: ${answer.kind}`);
  return answer.id;
}

const accountsIn = (data: string) => {
  mkdirSync(join(data, "codex-accounts"), { recursive: true });
  return readdirSync(join(data, "codex-accounts"));
};

void test("a setup keeps its name, colour and fields, and the provider's own stays as it was", async () => {
  const { services } = computer({ ...FIRST, tools: { claude: { args: "--own" } } });
  const id = await added(services, {
    name: "  Work  ",
    colour: "blue",
    tool: { provider: "claude", args: "--work", variables: [{ ...LOCKED, value: "made-up" }] },
  });
  equal(providerOfKey(id), "claude");
  const tool = { args: "--work", variables: [LOCKED] };
  deepEqual(services.settings().setups, [{ id, name: "Work", colour: "blue", tool }]);
  deepEqual(services.tools.for(id).typed("claude"), {
    args: ["--work"],
    variables: { [LOCKED.name]: "made-up" },
  });
  deepEqual(services.tools.typed("claude"), { args: ["--own"], variables: {} });
});

void test("a setup of Pi or OpenCode puts its provider in the agent menu", async () => {
  const { services } = computer();
  await added(services, { name: "Pi two", tool: { provider: "pi" } });
  equal(services.settings().piInPicker, true);
  equal(services.settings().directInPicker, undefined);
  await added(services, { name: "OpenCode two", tool: { provider: "opencode" } });
  equal(services.settings().directInPicker, true);
});

void test("where nothing encrypts, a setup with a locked value is not added, nor a Codex folder left", async () => {
  const { data, services } = computer();
  writeFileSync(join(data, "no-encryption"), "");
  const variables = [{ ...LOCKED, value: "made-up" }];
  for (const provider of ["claude", "codex"] as const)
    deepEqual(await addSetup(services, { name: "Work", tool: { provider, variables } }), {
      kind: "noEncryption",
    });
  deepEqual(services.settings(), FIRST);
  deepEqual(accountsIn(data), []);
});

void test("a path too long once written out adds no setup, and leaves no Codex folder", async () => {
  const { data, services } = computer();
  const path = `~/${"a".repeat(1022)}`;
  for (const provider of ["claude", "codex"] as const)
    deepEqual(await addSetup(services, { name: "Work", tool: { provider, path } }), {
      kind: "tooLong",
    });
  deepEqual(services.settings(), FIRST);
  deepEqual(accountsIn(data), []);
});

void test("a Codex setup is an account, in the folder the person named and with fields of its own", async () => {
  const { data, services } = computer();
  const home = join(root, "named");
  mkdirSync(home, { mode: 0o700 });
  const tool = { provider: "codex", home, args: "--work" } as const;
  const id = await added(services, { name: "Work", colour: "teal", tool });
  deepEqual(services.settings().codexAccounts, [
    { id, name: "Work", home, colour: "teal", tool: { args: "--work" } },
  ]);
  equal(services.settings().setups, undefined);
  deepEqual(accountsIn(data), [id]);
  const missing = { ...tool, home: join(root, "missing") };
  deepEqual(await addSetup(services, { name: "Side", tool: missing }), { kind: "noFolder" });
  deepEqual(accountsIn(data), [id]);
});

const OWN_CODEX: Settings = {
  ...FIRST,
  tools: { codex: { args: "--own", variables: [LOCKED], models: [{ id: "made-up-model" }] } },
};

void test("a Codex account added with nothing typed goes on with what Codex's own fields say", async () => {
  const { data, services } = computer(OWN_CODEX);
  await services.secrets.set("codex", { [LOCKED.name]: services.secrets.encrypt("made-up") });
  const before = readFileSync(join(data, "provider-secrets.json"), "utf8");
  // The dialog sends a field the person emptied again as it stands.
  const emptied = { args: " ", path: "", variables: [], models: [] };
  for (const fields of [{}, emptied]) {
    const id = await added(services, { name: "Work", tool: { provider: "codex", ...fields } });
    deepEqual(services.settings().codexAccounts?.at(-1), { id, name: "Work" });
  }
  equal(readFileSync(join(data, "provider-secrets.json"), "utf8"), before);
});

void test("a Codex account added with one field takes none of Codex's own along", async () => {
  const { services } = computer(OWN_CODEX);
  await services.secrets.set("codex", { [LOCKED.name]: services.secrets.encrypt("made-up") });
  const tool = { provider: "codex", args: "--work" } as const;
  const id = await added(services, { name: "Work", tool });
  deepEqual(services.settings().codexAccounts, [{ id, name: "Work", tool: { args: "--work" } }]);
  deepEqual(services.secrets.of(id), {});
});

void test("a setup the settings hold counts as added when what follows its save fails", async () => {
  const failure = new Error("made-up failure");
  for (const provider of ["codex", "claude"] as const) {
    const { data, services } = computer();
    const told: unknown[] = [];
    const failing: SetupServices = {
      ...services,
      signInChanged: () => Promise.reject(failure),
      failed: (error) => void told.push(error),
    };
    // Told that nothing was added, the person would add it once more.
    const id = await added(failing, { name: "Work", tool: { provider, args: "--work" } });
    deepEqual(told, [failure]);
    deepEqual(
      setupsOf(services.settings(), provider).map((one) => [one.id, one.name]),
      [[id, "Work"]],
    );
    deepEqual(accountsIn(data), provider === "codex" ? [id] : []);
  }
});

/** Setups whose own save fails, which nothing else is told of. */
const unsaved = (services: SetupServices): SetupServices => ({
  ...services,
  editSettings: () => Promise.reject(new Error("made-up failure")),
  failed: () => {
    throw new Error("told of twice");
  },
});

void test("a setup whose own save fails is not added, and leaves no Codex folder", async () => {
  const { data, services } = computer();
  for (const provider of ["codex", "claude"] as const)
    await rejects(
      addSetup(unsaved(services), { name: "Work", tool: { provider, args: "--work" } }),
      /made-up failure/,
    );
  deepEqual(services.settings(), FIRST);
  deepEqual(accountsIn(data), []);
});

const many = (provider: ProviderId) =>
  Array.from({ length: MAX_SETUPS }, (_, index) => ({
    id: `${provider}-0d8f2a6e-5b1c-4f7a-9e3d-${String(index).padStart(12, "0")}`,
    name: `Setup ${index}`,
  }));

void test("a provider's 21st setup is refused, and makes no folder", async () => {
  const full = { ...FIRST, setups: many("claude"), codexAccounts: many("codex") };
  const { data, services } = computer(full);
  for (const provider of ["claude", "codex"] as const)
    await rejects(addSetup(services, { name: "One more", tool: { provider } }), /20/);
  deepEqual(services.settings(), full);
  deepEqual(accountsIn(data), []);
  await added(services, { name: "First of Grok", tool: { provider: "grok" } });
});

void test("a new name or colour is an added setup's own, and a provider's own takes a colour alone", () => {
  const [one] = many("kiro");
  if (!one) throw new Error("no setup");
  const before: Settings = { ...FIRST, setups: [one] };
  deepEqual(changeLook(before, { id: one.id, name: " Side " }).setups, [{ ...one, name: "Side" }]);
  const blue = changeLook(before, { id: one.id, colour: "blue" });
  deepEqual(blue.setups, [{ ...one, colour: "blue" }]);
  deepEqual(changeLook(blue, { id: one.id, colour: null }), before);
  const own = changeLook(before, { id: "kiro", colour: "pink" });
  deepEqual(own, { ...before, ownColours: { kiro: "pink" } });
  deepEqual(changeLook(own, { id: "kiro", colour: null }), before);
  throws(() => changeLook(FIRST, { id: one.id, colour: "blue" }), /no such setup/);
  throws(() => changeLook(FIRST, { id: "codex", colour: "blue" }), /calls of their own/);
});

void test("a removed setup goes with its values, its sign-in time and what Settings ran on it", async () => {
  const { data, services, gone } = computer();
  const variables = [{ ...LOCKED, value: "made-up" }];
  const id = await added(services, { name: "Work", tool: { provider: "claude", variables } });
  const stays = await added(services, { name: "Side", tool: { provider: "claude", variables } });
  const cliModel = "claude/opus";
  await services.editSettings((now) => ({
    ...now,
    cliModel,
    agentSetup: id,
    fallback: { cli: "claude", account: id, model: cliModel, effort: null, serviceTier: null },
    signedIn: { [id]: "2026-12-25T10:00:00.000Z", codex: "2026-12-24T10:00:00.000Z" },
    signedOut: [id, "codex"],
  }));
  const left = await removeSetup(services, id);
  deepEqual(setupsOf(left, "claude"), [{ id: stays, name: "Side", tool: { variables: [LOCKED] } }]);
  deepEqual(
    [left.cliModel, left.agentSetup, left.fallback],
    [cliModel, undefined, undefined],
    "new applications go on with the provider's own setup",
  );
  deepEqual(left.signedIn, { codex: "2026-12-24T10:00:00.000Z" });
  deepEqual(left.signedOut, ["codex"]);
  deepEqual(services.secrets.of(id), {});
  equal(services.tools.for(stays).typed("claude").variables[LOCKED.name], "made-up");
  deepEqual(gone, [id]);
  await rejects(removeSetup(services, id), /no such setup/);
  await rejects(removeSetup(services, "claude"), /no such setup/);
  equal(readdirSync(data).includes("settings.json"), true);
});

void test("every provider can have a setup of its own", async () => {
  const { services } = computer();
  for (const provider of PROVIDER_IDS) {
    const id = await added(services, { name: provider, tool: { provider } });
    deepEqual(
      setupsOf(services.settings(), provider).map((setup) => setup.id),
      [id],
    );
  }
});
