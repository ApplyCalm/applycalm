import { readFile, rename, writeFile } from "node:fs/promises";
import {
  firstSupportedLanguage,
  parseSettings,
  type Settings,
  type SettingsChange,
} from "../shared/settings.ts";

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/**
 * The saved settings. Before the first save, the language follows the system and the appearance
 * follows the system's. A file the app cannot read is an error, never a reason to start over.
 */
export async function readSettings(
  file: string,
  systemLanguages: readonly string[],
): Promise<Settings> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (!isMissing(error)) throw error;
    return { language: firstSupportedLanguage(systemLanguages), appearance: "system" };
  }
  const value: unknown = JSON.parse(text);
  return parseSettings(value);
}

/** Writes the whole file beside the old one, then swaps it in, so a crash never leaves half a file. */
export async function writeSettings(file: string, settings: Settings): Promise<void> {
  const next = `${file}.next`;
  await writeFile(next, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
  await rename(next, file);
}

export interface SettingsKeeper {
  readonly current: () => Settings;
  readonly change: (change: SettingsChange) => Promise<Settings>;
}

/**
 * Applies changes one at a time, each to the settings the change before it left, and saves each
 * before the next begins. A change that cannot be saved is not kept. Its error reaches its own
 * caller, and the next change still runs.
 */
export function settingsKeeper(file: string, initial: Settings): SettingsKeeper {
  let settings = initial;
  let last: Promise<unknown> = Promise.resolve();
  const apply = async (change: SettingsChange): Promise<Settings> => {
    const next: Settings = { ...settings, ...change };
    await writeSettings(file, next);
    settings = next;
    return next;
  };
  return {
    current: () => settings,
    change: (change) => {
      const run = () => apply(change);
      const result = last.then(run, run);
      last = result;
      return result;
    },
  };
}
