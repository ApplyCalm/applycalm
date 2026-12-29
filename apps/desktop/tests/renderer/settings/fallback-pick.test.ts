// What the menu of the fallback agent hears of a pick. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { pickFallback } from "../../../src/renderer/settings/fallback-pick.ts";
import { fallbackAfter } from "../../../src/shared/fallback.ts";
import type { Agent } from "../../../src/shared/job.ts";
import type { Settings, SettingsChange } from "../../../src/shared/settings.ts";

const OWN: Agent = { account: null, model: null, effort: null, serviceTier: null };
const SMALL = { ...OWN, model: "gpt-small" };
const LARGE = { ...OWN, model: "gpt-large" };
const saved = (fallback: Agent): Settings => ({ language: "en", appearance: "light", fallback });

/** The press on a speed while the page showed the small model. */
const fast = (latest: Settings) => fallbackAfter(latest, SMALL, { serviceTier: "fast" });

/** Settings with `fallback`, and what was written to them. */
function settingsWith(fallback: Agent) {
  const written: SettingsChange[] = [];
  const changeSettings = async (change: SettingsChange) => {
    written.push(change);
    return saved(change.fallback ?? fallback);
  };
  const saveWith = async (save: (latest: Settings) => Promise<Settings | undefined>) => {
    try {
      await save(saved(fallback));
      return true;
    } catch {
      return false;
    }
  };
  return { written, saveWith, changeSettings };
}

void test("a speed picked for a fallback model that was changed since is told as not taken", async () => {
  const { written, saveWith, changeSettings } = settingsWith(LARGE);
  assert.equal(await pickFallback(saveWith, fast, { changeSettings }), false);
  assert.deepEqual(written, []);
});

void test("a pick that was kept is taken, and one that could not be saved fails", async () => {
  const { written, saveWith, changeSettings } = settingsWith(SMALL);
  assert.equal(await pickFallback(saveWith, fast, { changeSettings }), true);
  assert.deepEqual(written, [{ fallback: { ...SMALL, serviceTier: "fast" } }]);
  const refused = { changeSettings: () => Promise.reject(new Error("Cannot save")) };
  await assert.rejects(pickFallback(saveWith, fast, refused), /was not saved/);
});
