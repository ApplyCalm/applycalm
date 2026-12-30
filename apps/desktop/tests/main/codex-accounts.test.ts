import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import {
  accountEnv,
  accountUse,
  chooseAccount,
  defaultAliases,
  defaultHolder,
  deleteAccountFolder,
  envFor,
  homeHolds,
  makeAccount,
  ownFolderHolds,
  type Person,
  personal,
  removeAccount,
  renameAccount,
  runAccount,
  withAccount,
  withoutAccount,
} from "../../src/main/codex-accounts.ts";
import { codexSignIns } from "../../src/main/codex-sign-ins.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { keptMode } from "../../../../packages/core/tests/kept-mode.ts";

// The real path, as a named home is kept as the folder its path leads to.
const root = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-codex-accounts-")));
after(() => rmSync(root, { recursive: true, force: true }));

let folders = 0;
/** A fresh ApplyCalm data folder. */
function freshData(): string {
  folders += 1;
  const data = join(root, `data-${folders}`);
  mkdirSync(data);
  return data;
}

const BASE: Settings = { language: "en", appearance: "system" };
// Saving a file in a folder and removing it changes the folder's time, so one left alone keeps this.
const PAST = new Date("2026-01-01T00:00:00Z");

/** A folder's mode and owner, as stat gives them. */
const folder = (mode: number, uid: number) => ({ mode: 0o40000 | mode, uid });
const ID = /^codex-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function added(data: string, settings: Settings, name: string, home?: string) {
  const made = await makeAccount(data, home === undefined ? { name } : { name, home }, root);
  if (made.kind !== "made") throw new Error(`not made: ${made.kind}`);
  return { id: made.account.id, settings: withAccount(settings, made.account) };
}

/** Erases at once, as nothing else changes meanwhile. */
const erasing = <T>(erase: () => Promise<T>) => erase();

void test("Add account makes the account a Codex home in ApplyCalm's data folder that only the person can read", async () => {
  const data = freshData();
  const { settings, id } = await added(data, BASE, "  Work  ");
  assert.match(id, ID);
  assert.deepEqual(settings.codexAccounts, [{ id, name: "Work" }]);
  const home = join(data, "codex-accounts", id, "home");
  assert.equal(statSync(home).isDirectory(), true);
  for (const at of [home, dirname(home)]) assert.equal(statSync(at).mode & 0o777, keptMode(0o700));
  assert.equal(runAccount(data, settings).home, undefined);
});

void test("Add account with a Codex home the person names keeps that home and makes no other", async () => {
  const data = freshData();
  const named = join(root, "named-home");
  mkdirSync(named, { recursive: true, mode: 0o700 });
  const { settings, id } = await added(data, BASE, "Side", named);
  assert.deepEqual(settings.codexAccounts, [{ id, name: "Side", home: named }]);
  assert.equal(existsSync(join(data, "codex-accounts", id, "home")), false);
});

void test("an account whose home can't be made leaves no folder behind", async () => {
  // The account's folder has the longest path the system takes, so nothing fits in it.
  // Windows counts characters, with the four that Node puts before a long path. Others count bytes.
  const windows = process.platform === "win32";
  const others = process.platform === "darwin" ? 1023 : 4095;
  const longest = windows ? 32_762 : others;
  const lengthOf = (path: string) => (windows ? path.length : Buffer.byteLength(path));
  const room = longest - 2 - join("codex-accounts", `codex-${randomUUID()}`).length - 1;
  let data = freshData();
  while (room - lengthOf(data) > 1)
    data = join(data, "d".repeat(Math.min(200, room - lengthOf(data) - 1)));
  mkdirSync(data, { recursive: true });
  await assert.rejects(makeAccount(data, { name: "Work" }, root));
  assert.deepEqual(readdirSync(join(data, "codex-accounts")), []);
});

void test("a named home that is not a folder, or not a whole path, adds no account", async () => {
  const data = freshData();
  const file = join(root, "a-file");
  writeFileSync(file, "made-up");
  for (const home of [join(root, "no-such-folder"), file, join(file, "below"), "relative/home"]) {
    assert.deepEqual(await makeAccount(data, { name: "Side", home }, root), { kind: "noFolder" });
  }
  assert.equal(existsSync(join(data, "codex-accounts")), false);
});

void test("a home named through a link is kept as the folder the link leads to", async () => {
  const data = freshData();
  const real = join(root, "linked-real");
  mkdirSync(real, { mode: 0o700 });
  const link = join(root, "linked-home");
  symlinkSync(real, link);
  const { settings, id } = await added(data, BASE, "Side", link);
  assert.deepEqual(settings.codexAccounts, [{ id, name: "Side", home: real }]);
});

void test("a named home others may write in adds no account", async () => {
  const data = freshData();
  const shared = join(root, "shared-home");
  mkdirSync(shared);
  chmodSync(shared, 0o777);
  utimesSync(shared, PAST, PAST);
  assert.deepEqual(await makeAccount(data, { name: "Side", home: shared }, root), {
    kind: "shared",
  });
  assert.equal(existsSync(join(data, "codex-accounts")), false);
  assert.equal(statSync(shared).mtimeMs, PAST.getTime());
});

void test("a named home passes its check while it stays the private folder added, and fails once it changes", async () => {
  const data = freshData();
  const home = join(root, "checked-home");
  mkdirSync(home, { mode: 0o700 });
  const { settings, id } = await added(data, BASE, "Side", home);
  const used = accountUse(data, settings, id).home;
  assert.equal(await homeHolds(data, settings, used), true);
  chmodSync(home, 0o777);
  assert.equal(await homeHolds(data, settings, used), false);
  chmodSync(home, 0o700);
  assert.equal(await homeHolds(data, settings, used), true);
  // The same folder, reached through a link put in its place.
  renameSync(home, `${home}-moved`);
  symlinkSync(`${home}-moved`, home);
  assert.equal(await homeHolds(data, settings, used), false);
  rmSync(home);
  assert.equal(await homeHolds(data, settings, used), false);
});

void test("Settings starts Codex in an account's home only while that home holds", async () => {
  const data = freshData();
  const home = join(root, "settings-home");
  mkdirSync(home, { mode: 0o700 });
  const { settings, id } = await added(data, BASE, "Side", home);
  const shell = { PATH: "/usr/bin", CODEX_HOME: "/made-up/shell-home" };
  assert.deepEqual(await accountEnv(data, settings, id, shell), { ...shell, CODEX_HOME: home });
  assert.deepEqual(await accountEnv(data, settings, null, shell), shell);
  chmodSync(home, 0o777);
  assert.equal(await accountEnv(data, settings, id, shell), undefined);
});

void test("the homes ApplyCalm made and the person's own Codex can start a turn", async () => {
  const data = freshData();
  const { settings, id } = await added(data, BASE, "Work");
  assert.equal(await homeHolds(data, settings, accountUse(data, settings, id).home), true);
  assert.equal(await homeHolds(data, settings, undefined), true);
});

void test("a linked data folder works but a redirected account inside it cannot start Codex", async () => {
  const original = freshData();
  const data = original + "-link";
  symlinkSync(original, data, "dir");
  const { settings, id } = await added(data, BASE, "Work");
  const home = join(data, "codex-accounts", id, "home");
  assert.equal(await homeHolds(data, settings, home), true);
  assert.deepEqual(await accountEnv(data, settings, id, {}), { CODEX_HOME: realpathSync(home) });
  const other = freshData();
  renameSync(home, join(other, "home"));
  symlinkSync(join(other, "home"), home, "dir");
  utimesSync(join(other, "home"), PAST, PAST);
  assert.equal(await homeHolds(data, settings, home), false);
  assert.equal(await accountEnv(data, settings, id, {}), undefined);
  assert.equal(statSync(join(other, "home")).mtimeMs, PAST.getTime());
});

void test("a named home kept at a path in ApplyCalm's accounts folder is checked as named", async () => {
  const data = freshData();
  const elsewhere = join(root, "kept-in-accounts");
  mkdirSync(elsewhere, { mode: 0o700 });
  chmodSync(elsewhere, 0o777);
  mkdirSync(join(data, "codex-accounts"));
  const link = join(data, "codex-accounts", "old-home");
  symlinkSync(elsewhere, link);
  const old = { id: "codex-0b6e2f4a-7c1d-4e8b-9a3f-5d2c1b0a9e8f", name: "Old", home: link };
  const settings: Settings = { ...BASE, codexAccounts: [old] };
  assert.equal(await homeHolds(data, settings, link), false);
  assert.equal(await accountEnv(data, settings, old.id, {}), undefined);
});

void test("a named home the person can no longer read and write in fails its check and adds no account", async () => {
  const data = freshData();
  const home = join(root, "closed-home");
  mkdirSync(home, { mode: 0o700 });
  const { settings, id } = await added(data, BASE, "Side", home);
  const used = accountUse(data, settings, id).home;
  const inside = join(root, "closed-parent");
  mkdirSync(join(inside, "side"), { recursive: true, mode: 0o700 });
  chmodSync(home, 0o000);
  chmodSync(inside, 0o000);
  try {
    assert.equal(await homeHolds(data, settings, used), false);
    assert.deepEqual(await makeAccount(data, { name: "Again", home }, root), { kind: "noAccess" });
    const below = { name: "Below", home: join(inside, "side") };
    assert.deepEqual(await makeAccount(data, below, root), { kind: "noAccess" });
  } finally {
    chmodSync(home, 0o700);
    chmodSync(inside, 0o700);
  }
});

void test("a check that cannot read ApplyCalm's own data folder fails, rather than calling the home changed", async () => {
  const home = join(root, "rising-home");
  mkdirSync(home, { mode: 0o700 });
  const side = { id: "codex-7d3a9c2e-1b4f-4e6a-8c5d-2f9e0a1b3c4d", name: "Side", home };
  const settings: Settings = { ...BASE, codexAccounts: [side] };
  await assert.rejects(homeHolds(join(root, "no-data-here"), settings, home), { code: "ENOENT" });
});

void test("a folder is the person's alone when it is theirs and no one else may write in it", () => {
  const mac: Person = { platform: "darwin", uid: 501 };
  const linux: Person = { platform: "linux", uid: 1000 };
  const windows: Person = { platform: "win32", uid: -1 };
  assert.equal(personal(folder(0o700, 501), mac), true);
  assert.equal(personal(folder(0o755, 501), mac), true);
  // ApplyCalm cannot tell who else is in a folder's group, so one its group may write in is shared.
  assert.equal(personal(folder(0o775, 501), mac), false);
  assert.equal(personal(folder(0o757, 501), mac), false);
  assert.equal(personal(folder(0o700, 502), mac), false);
  assert.equal(personal(folder(0o775, 1000), linux), false);
  assert.equal(personal(folder(0o755, 1000), linux), true);
  assert.equal(personal(folder(0o777, 1000), linux), false);
  assert.equal(personal(folder(0o700, 0), linux), false);
  assert.equal(personal(folder(0o777, 0), windows), true);
});

void test("a named home in ApplyCalm's data folder, even through a link, adds no account", async () => {
  const data = freshData();
  const { id } = await added(data, BASE, "Work");
  const made = join(data, "codex-accounts", id, "home");
  mkdirSync(join(data, "workspace"));
  utimesSync(join(data, "workspace"), PAST, PAST);
  const link = join(root, `link-${folders}`);
  symlinkSync(made, link);
  for (const home of [data, made, join(data, "workspace"), link]) {
    assert.deepEqual(await makeAccount(data, { name: "Side", home }, root), { kind: "inData" });
  }
  assert.deepEqual(readdirSync(join(data, "codex-accounts")), [id]);
  assert.equal(statSync(join(data, "workspace")).mtimeMs, PAST.getTime());
});

void test("runs use the chosen account, and the person's own Codex when none is chosen or it is gone", async () => {
  const data = freshData();
  const { settings, id } = await added(data, BASE, "Work");
  assert.deepEqual(runAccount(data, settings), {
    id: null,
    home: undefined,
    providerFile: join(data, "codex-provider.json"),
  });
  const chosen = chooseAccount(settings, id);
  assert.deepEqual(runAccount(data, chosen), {
    id,
    home: join(data, "codex-accounts", id, "home"),
    providerFile: join(data, "codex-accounts", id, "provider.json"),
  });
  assert.equal(runAccount(data, { ...chosen, codexAccounts: [] }).id, null);
  assert.equal(chooseAccount(chosen, null).codexAccount, undefined);
});

void test("removing an account ApplyCalm made deletes its home and its provider, and runs go back to the person's own Codex", async () => {
  const data = freshData();
  const { settings, id } = await added(data, BASE, "Work");
  writeFileSync(join(data, "codex-accounts", id, "home", "auth.json"), "{}");
  const left = withoutAccount(chooseAccount(settings, id), id);
  await deleteAccountFolder(data, id);
  assert.deepEqual(left, { ...BASE, codexAccounts: [] });
  assert.equal(existsSync(join(data, "codex-accounts", id)), false);
});

void test("Add and Remove leave a redirected accounts folder alone", async () => {
  const data = freshData();
  const { settings, id } = await added(data, BASE, "Work");
  const keeper = settingsKeeper(join(data, "settings.json"), settings);
  const accounts = join(data, "codex-accounts");
  const other = freshData();
  renameSync(accounts, join(data, "saved"));
  mkdirSync(join(other, id));
  symlinkSync(other, accounts, "dir");
  await assert.rejects(removeAccount(data, keeper, codexSignIns(), { id, erasing }));
  assert.deepEqual(keeper.current().codexAccounts, [{ id, name: "Work" }]);
  await assert.rejects(makeAccount(data, { name: "Side" }, root));
  assert.deepEqual(readdirSync(other), [id]);
});

void test("removing an account with a named home leaves that home as it was", async () => {
  const data = freshData();
  const named = join(root, "kept-home");
  mkdirSync(named, { recursive: true, mode: 0o700 });
  writeFileSync(join(named, "auth.json"), "{}");
  const { settings, id } = await added(data, BASE, "Side", named);
  withoutAccount(settings, id);
  await deleteAccountFolder(data, id);
  assert.equal(existsSync(join(named, "auth.json")), true);
});

void test("the account holding the default folder is the made one whose folder it is in", async () => {
  const data = freshData();
  const work = await added(data, BASE, "Work");
  const own = join(root, "own-default");
  mkdirSync(own, { mode: 0o700 });
  // A named account shares the folder, and Remove leaves a named folder where it is.
  const side = await added(data, work.settings, "Side", own);
  assert.equal(await defaultHolder(data, side.settings, own), null);
  const home = join(data, "codex-accounts", work.id, "home");
  assert.equal(await defaultHolder(data, side.settings, home), work.id);
  assert.equal(await defaultHolder(data, side.settings, join(home, "cli")), work.id);
});

void test("the accounts sharing the default folder are a named one set to it and a made one whose home it is", async () => {
  const data = freshData();
  const work = await added(data, BASE, "Work");
  const own = join(root, "shared-default");
  mkdirSync(own, { mode: 0o700 });
  const side = await added(data, work.settings, "Side", own);
  assert.deepEqual(await defaultAliases(data, side.settings, own), [side.id]);
  const home = join(data, "codex-accounts", work.id, "home");
  assert.deepEqual(await defaultAliases(data, side.settings, home), [work.id]);
  // Codex keeps its login in the folder it is given, so a folder inside the home shares none.
  assert.deepEqual(await defaultAliases(data, side.settings, join(home, "cli")), []);
});

void test("a Remove whose delete fails keeps the account, so Remove can run again", async () => {
  const data = freshData();
  const { settings, id } = await added(data, BASE, "Work");
  const keeper = settingsKeeper(join(data, "settings.json"), settings);
  const accounts = join(data, "codex-accounts");
  // A folder the person cannot write to keeps the account's folder in it.
  chmodSync(accounts, 0o500);
  try {
    await assert.rejects(removeAccount(data, keeper, codexSignIns(), { id, erasing }));
  } finally {
    chmodSync(accounts, 0o700);
  }
  assert.deepEqual(keeper.current().codexAccounts, [{ id, name: "Work" }]);
  const left = await removeAccount(data, keeper, codexSignIns(), { id, erasing });
  assert.ok(typeof left !== "string");
  assert.deepEqual(left.codexAccounts, []);
  assert.equal(existsSync(join(accounts, id)), false);
});

void test("a named account's own folder holds while runs can read its provider there", async () => {
  const data = freshData();
  const named = realpathSync(mkdtempSync(join(root, "named-")));
  chmodSync(named, 0o700);
  const side = await added(data, BASE, "Side", named);
  const both = await added(data, side.settings, "Work");
  const { settings } = both;
  const own = join(data, "codex-accounts", side.id);
  assert.equal(await ownFolderHolds(data, settings, side.id), true);
  // A run that finds the folder gone keeps no confirmation and asks again.
  rmSync(own, { recursive: true });
  assert.equal(await ownFolderHolds(data, settings, side.id), true);
  writeFileSync(own, "");
  assert.equal(await ownFolderHolds(data, settings, side.id), false);
  rmSync(own);
  const moved = join(root, `moved-${side.id}`);
  mkdirSync(moved, { mode: 0o700 });
  symlinkSync(moved, own, "dir");
  assert.equal(await ownFolderHolds(data, settings, side.id), false);
  rmSync(own);
  mkdirSync(own, { mode: 0o700 });
  // A run still reads the provider in a folder it can't write to. Only a save there fails.
  for (const [mode, holds] of [
    [0, false],
    [0o600, false],
    [0o500, true],
  ] as const) {
    chmodSync(own, mode);
    try {
      assert.equal(await ownFolderHolds(data, settings, side.id), holds, mode.toString(8));
    } finally {
      chmodSync(own, 0o700);
    }
  }
  // A made account keeps its home in that folder, which the home's own check reads.
  const work = join(data, "codex-accounts", both.id);
  renameSync(work, `${work}-moved`);
  symlinkSync(`${work}-moved`, work, "dir");
  assert.equal(await ownFolderHolds(data, settings, both.id), true);
  assert.equal(await ownFolderHolds(data, settings, null), true);
  assert.equal(await ownFolderHolds(data, BASE, side.id), true);
});

void test("rename trims the new name, and an account that is not there is an error", async () => {
  const data = freshData();
  const { settings, id } = await added(data, BASE, "Work");
  assert.deepEqual(renameAccount(settings, id, " Evenings ").codexAccounts, [
    { id, name: "Evenings" },
  ]);
  const other = "codex-7a1e9c3b-2d4f-4b6a-8c0e-5f7d9b1a3c2e";
  assert.throws(() => renameAccount(settings, other, "Side"));
  assert.throws(() => chooseAccount(settings, other));
  assert.throws(() => withoutAccount(settings, other));
});

void test("an account's home wins over a CODEX_HOME the shell set, and the person's own Codex keeps it", () => {
  const env = { PATH: "/usr/bin", CODEX_HOME: "/made-up/shell-home" };
  assert.deepEqual(envFor(env, "/made-up/account-home"), {
    PATH: "/usr/bin",
    CODEX_HOME: "/made-up/account-home",
  });
  assert.deepEqual(envFor(env, undefined), env);
});

void test("only an explicit Codex choice switches away from OpenCode", async () => {
  const { settings, id } = await added(freshData(), BASE, "Work");
  const openCode = { source: "direct", model: "openai/sample" } as const;
  const selected = { ...settings, codexAccount: id, openCode };
  assert.equal(chooseAccount(selected, null).openCode, undefined);
  assert.equal(chooseAccount(selected, id).openCode, undefined);
  assert.deepEqual(withoutAccount(selected, id).openCode, openCode);
});

void test("switching to Codex clears the Pi level with its model", () => {
  const pi = { ...BASE, piModel: "openai/sample", piEffort: "off" } as const;
  assert.deepEqual(chooseAccount(pi, null), BASE);
});
