import assert from "node:assert/strict";
import { test } from "node:test";
import type { MenuItemConstructorOptions } from "electron";
import { menuTemplate } from "../../src/main/menu.ts";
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
  return items(menuTemplate(text.t, platform));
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
  const [item] = (await menuIn("en", "darwin")).filter(({ role }) => role === "pasteAndMatchStyle");
  assert.equal(item?.accelerator, "Shift+Cmd+V");
});
