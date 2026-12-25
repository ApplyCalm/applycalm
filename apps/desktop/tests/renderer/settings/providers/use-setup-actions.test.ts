// An account is added in turn with the other changes, and the page hears why none was.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addThrough } from "../../../../src/renderer/settings/providers/use-setup-actions.ts";
import type { Settings } from "../../../../src/shared/settings.ts";
import type { SetupAdded } from "../../../../src/shared/setup-calls.ts";
import type { SettingsState } from "../../../../src/renderer/use-settings.ts";

const settings: Settings = { language: "en", appearance: "system" };
const added: SetupAdded = {
  kind: "added",
  id: "claude-00000000-0000-4000-8000-000000000001",
  settings,
};

/** A save that keeps what it is given, and nothing when the main process gave no settings. */
const saving = (shown: (Settings | undefined)[]): SettingsState["saveWith"] => {
  return async (save) => {
    const kept = await save(settings);
    shown.push(kept);
    return kept !== undefined;
  };
};

void test("an added account shows the settings that hold it, and a refused one leaves them", async () => {
  const shown: (Settings | undefined)[] = [];
  assert.deepEqual(await addThrough(saving(shown), () => Promise.resolve(added)), added);
  const refused = await addThrough(saving(shown), () => Promise.resolve({ kind: "noEncryption" }));
  assert.deepEqual(refused, { kind: "noEncryption" });
  assert.deepEqual(shown, [settings, undefined]);
});

void test("an account that was not kept is an error with its cause", async () => {
  const cause = new Error("The disk is full.");
  await assert.rejects(
    addThrough(saving([]), () => Promise.reject(cause)),
    (error: unknown) => error instanceof Error && error.cause === cause,
  );
  await assert.rejects(
    addThrough(
      () => Promise.resolve(false),
      () => Promise.resolve(added),
    ),
  );
});
