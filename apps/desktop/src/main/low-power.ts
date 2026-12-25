// Whether the computer is in its low power mode, which Electron does not tell. T3 Code reads it on
// Linux alone. macOS says it through its own pmset. Windows is not read, so nothing is known there.
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";

const ANSWER_MS = 2000;
const LINUX_PROFILE = "/sys/firmware/acpi/platform_profile";

/** What `said`, the system's own words, tell of low power mode, or undefined when nothing. */
export function lowPowerIn(platform: "darwin" | "linux", said: string): boolean | undefined {
  if (platform === "linux") return said.trim() === "" ? undefined : said.trim() === "low-power";
  // A Mac with a high power mode names three energy modes in place of the one switch. 1 is low.
  const mode = /^\s*(?:lowpowermode|powermode)\s+(\d)\b/m.exec(said)?.[1];
  return mode === undefined ? undefined : mode === "1";
}

export async function lowPower(platform: NodeJS.Platform): Promise<boolean | undefined> {
  try {
    if (platform === "linux") return lowPowerIn(platform, await readFile(LINUX_PROFILE, "utf8"));
    if (platform !== "darwin") return undefined;
    const { stdout } = await promisify(execFile)("/usr/bin/pmset", ["-g"], { timeout: ANSWER_MS });
    return lowPowerIn(platform, stdout);
  } catch {
    // A computer without this file or program tells nothing, which holds nothing back.
    return undefined;
  }
}
