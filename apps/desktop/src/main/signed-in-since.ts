// Whether someone signed in since a time: in ApplyCalm, by the time Settings kept, and to Codex
// anywhere, by when its sign-in file changed. Only the file's time is read, never the file. Codex
// can keep its sign-in in the system's keyring instead, and the other tools renew theirs too often.
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { homePath, UnusableHome } from "./codex-sessions.ts";
import { isFileError } from "./file-errors.ts";
import type { Settings } from "../shared/settings.ts";
import type { OwnTools } from "./own-tools.ts";
import { type HarnessId, harnessOf, type RunAgent } from "./run-agent.ts";

/** What Settings keeps the time of a sign-in under: the tool, or the setup it was for. */
export const signInKey = (provider: HarnessId, account: string | null): string =>
  account ?? provider;

/**
 * Whether the sign-in `agent` runs with changed after `at`. Codex renews its own every few days,
 * which counts as a change too, as no time tells the two apart.
 */
export const signedInSince =
  (tools: Pick<OwnTools, "for">, settings: () => Settings) =>
  async (
    agent: Pick<RunAgent, "account" | "home" | "piModel" | "openCode" | "cliModel">,
    at: string,
  ): Promise<boolean> => {
    const harness = harnessOf(agent);
    const signedIn = settings().signedIn?.[signInKey(harness, agent.account)];
    if (signedIn !== undefined && Date.parse(signedIn) > Date.parse(at)) return true;
    if (harness !== "codex") return false;
    try {
      const env = tools.for(agent.account).placed("codex");
      const home = homePath(agent.home === undefined ? env : { ...env, CODEX_HOME: agent.home });
      return (await stat(join(home, "auth.json"))).mtimeMs > Date.parse(at);
    } catch (error) {
      // With no file to compare, the turn itself says whether Codex is signed in.
      if (isFileError(error) || error instanceof UnusableHome) return false;
      throw error;
    }
  };
