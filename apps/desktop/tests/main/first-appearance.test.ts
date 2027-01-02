// The light or dark the app opens in. A Linux desktop such as XFCE tells of a dark theme by the
// theme alone, and Electron takes that up only as the choice changes (first-appearance.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { openIn } from "../../src/main/first-appearance.ts";

type Source = Parameters<typeof openIn>[0]["themeSource"];

/** What Electron was told, one after the other. */
function told(appearance: Source, platform: NodeJS.Platform): Source[] {
  const all: Source[] = [];
  const theme = {
    get themeSource(): Source {
      return all.at(-1) ?? "system";
    },
    set themeSource(source: Source) {
      all.push(source);
    },
  };
  openIn(theme, appearance, platform);
  return all;
}

void test("on Linux the app that follows the system has Electron look at the theme again", () => {
  assert.deepEqual(told("system", "linux"), ["light", "system"]);
});

void test("a look the person chose, and the other systems, are told of once", () => {
  assert.deepEqual(told("dark", "linux"), ["dark"]);
  assert.deepEqual(told("light", "linux"), ["light"]);
  assert.deepEqual(told("system", "darwin"), ["system"]);
  assert.deepEqual(told("system", "win32"), ["system"]);
});
