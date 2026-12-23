// What goes wrong in Settings' Phones, and where the page says so: an Off or a removal that cannot be
// saved, a taken port, a copy that fails and phones that cannot be read (ARCHITECTURE §8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phones-trouble
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync, rmdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { Redacted } from "effect";
import { isolated } from "../../src/renderer/format.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { messagesOf } from "./messages.ts";
import {
  accessChoice,
  codeShown,
  HERE,
  pairOne,
  phoneRow,
  press,
  removePhone,
} from "./phone-steps.ts";

const neverInFront = watchFront();

void test(
  "an Off that cannot be saved is not shown as Off, and both choices can be tried again",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("phones-off");
    const settings = { language: "en", appearance: "light", phones: { on: true } } as const;
    const app = await startApp(folder, settings, HERE);
    try {
      await openSettings(app.page, "phones");
      const [on, off] = [accessChoice(app.page, say, "on"), accessChoice(app.page, say, "off")];
      await shown(app.page.getByRole("button", { name: say("settings.phones.showCode") }));
      // A folder where the settings are written first.
      const inTheWay = join(folder, "settings.json.next");
      mkdirSync(inTheWay);
      await off.click();
      await shown(app.page.getByText(say("settings.phones.offNotSaved")));
      assert.deepEqual([await on.isChecked(), await off.isChecked()], [false, false]);
      // The row says what went wrong, and once is enough.
      assert.equal(await app.page.getByText(say("settings.phones.failed")).count(), 0);
      await on.click();
      await shown(app.page.getByRole("button", { name: say("settings.phones.showCode") }));
      assert.equal(await on.isChecked(), true);
      await off.click();
      await shown(app.page.getByText(say("settings.phones.offNotSaved")));
      rmdirSync(inTheWay);
      await off.click();
      await shown(app.page.getByText(say("settings.phones.offNotSaved")), { state: "detached" });
      assert.equal(await off.isChecked(), true);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a port taken on one network is said, and another port opens on both",
  LIMIT,
  async () => {
    const say = messagesOf("ar");
    const other = createServer().unref();
    other.listen(0, "::1");
    await once(other, "listening");
    const at = other.address();
    assert.ok(typeof at === "object" && at !== null);
    const folder = freshFolder("phones-partly");
    const app = await startApp(
      folder,
      { language: "ar", appearance: "dark", phones: { on: true, port: at.port } },
      { APPLYCALM_PHONE_ADDRESSES: "127.0.0.1 ::1" },
    );
    try {
      await openSettings(app.page, "phones");
      const says = app.page.getByText(say("settings.phones.portTakenPartly"));
      await shown(says);
      assert.deepEqual((await codeShown(app.page, say, folder)).hosts, ["127.0.0.1"]);
      await press(app.page, say("settings.phones.close"));
      await press(app.page, say("settings.phones.otherPort"));
      await shown(says, { state: "detached" });
      const invite = await codeShown(app.page, say, folder);
      assert.deepEqual([invite.hosts, invite.port === at.port], [["127.0.0.1", "::1"], false]);
    } finally {
      await app.close();
      other.close();
    }
  },
);

void test(
  "with larger text in the smallest window, a copy that failed says so in view",
  LIMIT,
  async () => {
    const say = messagesOf("ar");
    const folder = freshFolder("phones-small");
    const app = await startApp(
      folder,
      { language: "ar", appearance: "dark", textSize: "larger", phones: { on: true } },
      HERE,
    );
    try {
      await setPageSize(app.page, { width: 960, height: 640 });
      await openSettings(app.page, "phones");
      const { code } = await codeShown(app.page, say, folder);
      const panel = app.page.getByRole("dialog", { name: say("settings.phones.add"), exact: true });
      writeFileSync(join(folder, "no-clipboard"), "");
      await press(app.page, say("pack.copied"));
      await shown(panel.getByText(say("settings.phones.copyFailed")));
      const failed = await panel.getByRole("alert").boundingBox();
      const close = await panel
        .getByRole("button", { name: say("settings.phones.close"), exact: true })
        .boundingBox();
      assert.ok(failed !== null && close !== null);
      assert.ok(failed.y + failed.height <= close.y, "The person has to scroll to see it");
      // Only now does the code's text show, for the person to copy.
      assert.ok(
        (await panel.locator("[data-part=phone-code]").innerText()).includes(Redacted.value(code)),
      );
    } finally {
      await app.close();
    }
  },
);

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a phone that cannot be removed is named in its list, and phones that cannot be read say so`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const name = "Rana's phone";
      const folder = freshFolder(`phones-kept-${language}`);
      const app = await startApp(folder, { language, appearance: "light" }, HERE);
      const db = new DatabaseSync(join(folder, "workspace", DATABASE_FILE));
      try {
        await pairOne(app.page, say, folder, name);
        db.exec("PRAGMA busy_timeout = 5000");
        db.exec(`CREATE TRIGGER refuse_removal BEFORE UPDATE OF revoked_at ON paired_devices
          BEGIN SELECT RAISE(ABORT, 'Removal refused'); END`);
        await removePhone(app.page, say, name);
        const list = app.page.getByRole("region", { name: say("settings.phones.yours") });
        await shown(list.getByText(say("settings.phones.removeFailed", { name: isolated(name) })));
        await shown(phoneRow(app.page, name).getByText(say("settings.phones.here")));
        assert.equal(await app.page.getByText(say("settings.phones.failed")).count(), 0);
        db.exec("ALTER TABLE paired_devices RENAME TO away");
        await app.page.reload();
        const section = app.page.getByRole("region", { name: say("settings.phones.section") });
        await shown(section.getByText(say("settings.phones.loadFailed")));
        db.exec("ALTER TABLE away RENAME TO paired_devices");
      } finally {
        db.close();
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
