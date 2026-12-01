import { readFile, rename, writeFile } from "node:fs/promises";
import { firstSupportedLanguage, parseSettings, type Settings } from "../shared/settings.ts";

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

/**
 * Saves one at a time, in the order they were asked for. A failed save reaches its own caller,
 * and the next save still runs.
 */
export function settingsWriter(file: string): (settings: Settings) => Promise<void> {
  let last: Promise<void> = Promise.resolve();
  return (settings) => {
    const write = () => writeSettings(file, settings);
    last = last.then(write, write);
    return last;
  };
}
