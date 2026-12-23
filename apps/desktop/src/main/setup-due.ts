// Whether this start is the first one of a new data folder, which opens on the set-up pages.
import { access } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { LoadedSettings } from "../shared/settings.ts";
import { isMissing } from "./file-errors.ts";
import { readSettings, writeSettings } from "./settings-store.ts";

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

/**
 * The saved settings, with the set-up begun when neither they nor a workspace were there. Saved at
 * once, since the workspace this start makes would hide at the next one that the set-up is open.
 */
export async function startSettings(
  file: string,
  systemLanguages: readonly string[],
): Promise<LoadedSettings> {
  const known = (await exists(file)) || (await exists(join(dirname(file), "workspace")));
  const loaded = await readSettings(file, systemLanguages);
  if (known) return loaded;
  const settings = { ...loaded.settings, setup: "welcome" } as const;
  await writeSettings(file, settings);
  return { settings };
}
