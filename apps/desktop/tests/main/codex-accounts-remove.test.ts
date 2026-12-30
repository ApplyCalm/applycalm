// Remove of a Codex account whose folder changed since the person read what goes with it.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { makeAccount, removeAccount, withAccount } from "../../src/main/codex-accounts.ts";
import { codexSignIns } from "../../src/main/codex-sign-ins.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";

void test("an account stays, folder and all, when more would go with it than the person read", async () => {
  const data = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-codex-remove-")));
  after(() => rmSync(data, { recursive: true, force: true }));
  const made = await makeAccount(data, { name: "Work" }, data);
  assert.ok(made.kind === "made");
  const { id } = made.account;
  const settings = withAccount({ language: "en", appearance: "system" }, made.account);
  const keeper = settingsKeeper(join(data, "settings.json"), settings);
  const stays = { id, erasing: () => Promise.resolve("changed" as const) };
  assert.equal(await removeAccount(data, keeper, codexSignIns(), stays), "changed");
  assert.equal(existsSync(join(data, "codex-accounts", id, "home")), true);
  assert.deepEqual(keeper.current().codexAccounts, [{ id, name: "Work" }]);
  assert.notEqual(
    await removeAccount(data, keeper, codexSignIns(), { id, erasing: (erase) => erase() }),
    "changed",
  );
  assert.equal(existsSync(join(data, "codex-accounts", id)), false);
});
