import assert from "node:assert/strict";
import { test } from "node:test";
import type { KeyboardInputEvent, MenuItemConstructorOptions } from "electron";
import { APP_ADDRESS } from "../../src/main/app-address.ts";
import { menuTemplate, pasteInline } from "../../src/main/menu.ts";
import { startMainI18n } from "../../src/main/main-i18n.ts";

const PLATFORMS = ["darwin", "win32", "linux"] as const;

function items(template: readonly MenuItemConstructorOptions[]): MenuItemConstructorOptions[] {
  return template.flatMap((item) => {
    const submenu = Array.isArray(item.submenu) ? items(item.submenu) : [];
    return item.type === "separator" ? submenu : [item, ...submenu];
  });
}

async function menuIn(language: "en" | "ar", platform: NodeJS.Platform) {
  const text = await startMainI18n(language);
  return items(menuTemplate(text.t, platform, { inline, update }));
}

void test("every menu item has a label from the message files, in each language", async () => {
  for (const platform of PLATFORMS) {
    const english = await menuIn("en", platform);
    const arabic = await menuIn("ar", platform);
    assert.equal(arabic.length, english.length, platform);
    for (const [index, item] of arabic.entries()) {
      const label = english[index]?.label;
      // An item with a role and no label shows Electron's English name for that role.
      assert.ok(typeof item.label === "string" && item.label !== "", `${platform} item ${index}`);
      assert.ok(typeof label === "string" && label !== "", `${platform} item ${index}`);
      if (label !== "ApplyCalm") assert.notEqual(item.label, label, `${platform}: ${label}`);
    }
  }
});

void test("the menu offers no reload and no developer tools", async () => {
  for (const platform of PLATFORMS) {
    const roles = (await menuIn("en", platform)).map((item) => item.role);
    for (const role of ["reload", "forceReload", "toggleDevTools"] as const) {
      assert.ok(!roles.includes(role), `${platform} has ${role}`);
    }
  }
});

void test("the menu keeps copy, paste and quit, which macOS takes from the menu", async () => {
  const roles = (await menuIn("en", "darwin")).map((item) => item.role);
  for (const role of ["copy", "paste", "selectAll", "undo", "quit"] as const) {
    assert.ok(roles.includes(role), role);
  }
});

void test("on macOS the paste that keeps a long text in the message has T3 Code's key", async () => {
  const [item] = (await menuIn("en", "darwin")).filter(({ accelerator }) => accelerator);
  assert.equal(item?.label, "Paste and Match Style");
  assert.equal(item.accelerator, "Shift+Cmd+V");
  assert.ok(item.click !== undefined);
});

/** What the item does to a page at `address`, in order. The clipboard stays out of the test. */
function pastedInto(address: string): string[] {
  const did: string[] = [];
  const page = {
    getURL: () => address,
    sendInputEvent: ({ keyCode, modifiers = [] }: KeyboardInputEvent) => {
      did.push([...modifiers, keyCode].join("+"));
    },
    pasteAndMatchStyle: () => {
      did.push("paste");
    },
  };
  pasteInline(page);
  return did;
}

void test("the item gives the app's page the key before the paste, as a press of the key does", () => {
  assert.deepEqual(pastedInto(`${APP_ADDRESS}/index.html`), ["cmd+shift+V", "paste"]);
});

void test("an employer's page gets the paste and no key, and no page at all gets nothing", () => {
  assert.deepEqual(pastedInto("https://jobs.example.com/apply"), ["paste"]);
  assert.doesNotThrow(() => pasteInline(null));
});

const inline = () => undefined;
const update = () => undefined;

void test("the menu looks for a newer version, and has no such item where nothing brings one", async () => {
  const text = await startMainI18n("en");
  for (const platform of PLATFORMS) {
    const [first] = menuTemplate(text.t, platform, { inline, update });
    const named = items(first === undefined ? [] : [first]).find(
      ({ label }) => label === "Check for Updates…",
    );
    assert.equal(named?.click, update, platform);
    const without = items(menuTemplate(text.t, platform, { inline, update: undefined }));
    assert.ok(!without.some(({ label }) => label === "Check for Updates…"), platform);
  }
});
