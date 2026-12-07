import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  chooseAccount,
  deleteAccountFolder,
  envFor,
  makeAccount,
  removeAccount,
  renameAccount,
  roomForAccount,
  runAccount,
  withAccount,
  withoutAccount,
} from "../../src/main/codex-accounts.ts";
import { codexSignIns } from "../../src/main/codex-sign-ins.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";
import { MAX_CODEX_ACCOUNTS, type Settings } from "../../src/shared/settings.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-codex-accounts-"));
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
const ID = /^codex-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function added(data: string, settings: Settings, name: string, home?: string) {
  const made = await makeAccount(data, home === undefined ? { name } : { name, home });
  if (made.kind !== "made") throw new Error(`not made: ${made.kind}`);
  return { id: made.account.id, settings: withAccount(settings, made.account) };
}

void test("Add account makes the account a Codex home in ApplyCalm's data folder that only the person can read", async () => {
  const data = freshData();
  const { settings, id } = await added(data, BASE, "  Work  ");
  assert.match(id, ID);
  assert.deepEqual(settings.codexAccounts, [{ id, name: "Work" }]);
  const home = join(data, "codex-accounts", id, "home");
  assert.equal(statSync(home).isDirectory(), true);
  assert.equal(statSync(home).mode & 0o777, 0o700);
  assert.equal(statSync(join(data, "codex-accounts", id)).mode & 0o777, 0o700);
  assert.equal(runAccount(data, settings).home, undefined);
});

void test("Add account with a Codex home the person names keeps that home and makes no other", async () => {
  const data = freshData();
  const named = join(root, "named-home");
  mkdirSync(named, { recursive: true });
  const { settings, id } = await added(data, BASE, "Side", named);
  assert.deepEqual(settings.codexAccounts, [{ id, name: "Side", home: named }]);
  assert.equal(existsSync(join(data, "codex-accounts", id, "home")), false);
});

void test("a named home that is not a folder, or not a whole path, adds no account", async () => {
  const data = freshData();
  const file = join(root, "a-file");
  writeFileSync(file, "made-up");
  for (const home of [join(root, "no-such-folder"), file, join(file, "below"), "relative/home"]) {
    assert.deepEqual(await makeAccount(data, { name: "Side", home }), { kind: "noFolder" });
  }
  assert.equal(existsSync(join(data, "codex-accounts")), false);
});

void test("a named home in ApplyCalm's data folder, even through a link, adds no account", async () => {
  const data = freshData();
  const { id } = await added(data, BASE, "Work");
  const made = join(data, "codex-accounts", id, "home");
  mkdirSync(join(data, "workspace"));
  const link = join(root, `link-${folders}`);
  symlinkSync(made, link);
  for (const home of [data, made, join(data, "workspace"), link]) {
    assert.deepEqual(await makeAccount(data, { name: "Side", home }), { kind: "inData" });
  }
  assert.deepEqual(readdirSync(join(data, "codex-accounts")), [id]);
});

void test("a 21st account is refused before ApplyCalm makes it a folder", async () => {
  const data = freshData();
  const full: Settings = {
    ...BASE,
    codexAccounts: Array.from({ length: MAX_CODEX_ACCOUNTS }, (_, index) => ({
      id: `codex-0d8f2a6e-5b1c-4f7a-9e3d-${String(index).padStart(12, "0")}`,
      name: `Account ${index}`,
    })),
  };
  assert.throws(() => roomForAccount(full), /20 Codex accounts/);
  const { settings } = await added(data, BASE, "Work");
  roomForAccount(settings);
  const made = await makeAccount(data, { name: "One more" });
  if (made.kind !== "made") throw new Error(`not made: ${made.kind}`);
  assert.throws(() => withAccount(full, made.account), /20 Codex accounts/);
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

void test("removing an account with a named home leaves that home as it was", async () => {
  const data = freshData();
  const named = join(root, "kept-home");
  mkdirSync(named, { recursive: true });
  writeFileSync(join(named, "auth.json"), "{}");
  const { settings, id } = await added(data, BASE, "Side", named);
  withoutAccount(settings, id);
  await deleteAccountFolder(data, id);
  assert.equal(existsSync(join(named, "auth.json")), true);
});

void test("a Remove whose delete fails keeps the account, so Remove can run again", async () => {
  const data = freshData();
  const { settings, id } = await added(data, BASE, "Work");
  const keeper = settingsKeeper(join(data, "settings.json"), settings);
  const accounts = join(data, "codex-accounts");
  // A folder the person cannot write to keeps the account's folder in it.
  chmodSync(accounts, 0o500);
  try {
    await assert.rejects(removeAccount(data, keeper, codexSignIns(), id));
  } finally {
    chmodSync(accounts, 0o700);
  }
  assert.deepEqual(keeper.current().codexAccounts, [{ id, name: "Work" }]);
  const left = await removeAccount(data, keeper, codexSignIns(), id);
  assert.deepEqual(left.codexAccounts, []);
  assert.equal(existsSync(join(accounts, id)), false);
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
