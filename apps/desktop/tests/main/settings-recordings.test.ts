// Whether recordings of the agent's tab are on is asked as a turn works, and one the person ended by
// turning them off does not go on when they turn them on again (T3_FEATURES §7).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { settingsKeeper } from "../../src/main/settings-store.ts";

void test("recordings that go off and on again count as another time", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-settings-recordings-"));
  const keeper = settingsKeeper(join(folder, "settings.json"), {
    language: "en",
    appearance: "light",
  });
  assert.equal(keeper.recordsTab(), undefined);
  await keeper.change({ recordTab: true });
  const first = keeper.recordsTab();
  await keeper.change({ appearance: "dark" });
  assert.equal(keeper.recordsTab(), first);
  await keeper.change({ recordTab: false });
  assert.equal(keeper.recordsTab(), undefined);
  await keeper.change({ recordTab: true });
  assert.notEqual(keeper.recordsTab(), undefined);
  assert.notEqual(keeper.recordsTab(), first);
  rmSync(folder, { recursive: true, force: true });
});
