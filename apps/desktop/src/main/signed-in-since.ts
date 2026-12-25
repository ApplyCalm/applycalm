// Whether someone signed in since a time: to Codex anywhere, by when its sign-in file changed, and
// to another tool in ApplyCalm, by the time Settings kept. Only the file's time is read, never the
// file. The other tools renew theirs too often, or keep none.
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { homePath, UnusableHome } from "./codex-sessions.ts";
import { isFileError } from "./file-errors.ts";
import type { Settings } from "../shared/settings.ts";
import { harnessOf, type RunAgent } from "./run-agent.ts";

/**
 * Whether the sign-in `agent` runs with changed after `at`. Codex renews its own every few days,
 * which counts as a change too, as no time tells the two apart.
 */
export const signedInSince =
  (env: Readonly<Record<string, string>>, settings: () => Settings) =>
  async (
    agent: Pick<RunAgent, "home" | "piModel" | "openCode" | "cliModel">,
    at: string,
  ): Promise<boolean> => {
    const harness = harnessOf(agent);
    if (harness !== "codex") {
      const signedIn = settings().signedIn?.[harness];
      return signedIn !== undefined && Date.parse(signedIn) > Date.parse(at);
    }
    try {
      const home = homePath(agent.home === undefined ? env : { ...env, CODEX_HOME: agent.home });
      return (await stat(join(home, "auth.json"))).mtimeMs > Date.parse(at);
    } catch (error) {
      // With no file to compare, the turn itself says whether Codex is signed in.
      if (isFileError(error) || error instanceof UnusableHome) return false;
      throw error;
    }
  };
