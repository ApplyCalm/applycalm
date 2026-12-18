import { existsSync } from "node:fs";
import { join } from "node:path";

// Activity is held in memory, so a broken workspace cannot interrupt this read.
export function activityCheck(userData: string | undefined) {
  if (userData === undefined) return undefined;
  const marker = join(userData, "workspace", "fail-browser-activity");
  return () => {
    if (existsSync(marker)) throw new Error("Browser activity unavailable");
  };
}

/** How the end-to-end tests run the app: hidden, and in a folder of their own. */
export interface TestRun {
  readonly background: boolean;
  readonly userData: string | undefined;
  /**
   * Where the main process fails on cue, so a test sees what an error nothing catches does
   * (ARCHITECTURE §9): as the app starts, or at each move of its page to another of its pages.
   */
  readonly fail: "start" | "moves" | undefined;
  /**
   * The folder that stands in for the PATH, the home folder and the application folders when
   * Settings looks for providers' tools, so a test never runs the person's own.
   */
  readonly providerRoot: string | undefined;
  /**
   * The sites of this computer, each a scheme, a host and a port, that the agent may open and
   * read as the public web: the test's own form servers (ARCHITECTURE §4.4).
   */
  readonly localSites: readonly string[];
}

const failOf = (cue: string | undefined): TestRun["fail"] =>
  cue === "start" || cue === "moves" ? cue : undefined;

const folderOf = (value: string | undefined): string | undefined =>
  value === undefined || value === "" ? undefined : value;

/**
 * Reads the variables the end-to-end tests set, in a test build only. A person's build ignores
 * them, so a variable another program left set cannot move the folder that holds the person's
 * data.
 */
export function testRun(
  env: Readonly<Record<string, string | undefined>>,
  testBuild: boolean,
): TestRun {
  if (!testBuild) {
    return {
      background: false,
      userData: undefined,
      fail: undefined,
      providerRoot: undefined,
      localSites: [],
    };
  }
  return {
    background: env["APPLYCALM_BACKGROUND"] === "1",
    userData: folderOf(env["APPLYCALM_USER_DATA"]),
    fail: failOf(env["APPLYCALM_FAIL"]),
    providerRoot: folderOf(env["APPLYCALM_PROVIDER_ROOT"]),
    localSites: (env["APPLYCALM_LOCAL_SITES"] ?? "").split(/\s+/).filter((site) => site !== ""),
  };
}
