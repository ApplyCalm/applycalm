// The harness of every run, with what each tool starts with: the installation this computer has, and
// what the person set for it. A test's script takes the place of its turns.
import { join } from "node:path";
import { safeStorage } from "electron";
import type { Settings } from "../shared/settings.ts";
import { cliSetup } from "./cli-catalog.ts";
import { homeHolds } from "./codex-accounts.ts";
import type { CodexSessions } from "./codex-sessions.ts";
import {
  fakeReplyLog,
  fakeTaskLog,
  fakeTurns,
  type HarnessCallbacks,
  importHarness,
} from "./import-harness.ts";
import { openCodeInstallation } from "./opencode.ts";
import { type OwnTools, ownTools, type ToolReading } from "./own-tools.ts";
import { piSetup } from "./pi-catalog.ts";
import type { SearchRoots } from "./provider-find.ts";
import { codexChosen } from "./run-settings.ts";
import { encryptionByFile } from "./test-run.ts";
import { appToolsAtWork } from "./tools-at-work.ts";
import { systemEncryption, toolSecrets } from "./tool-secrets.ts";
import { tracing } from "./traced-turns.ts";
import { appTraces } from "./traces.ts";
import { turnsWithTyped } from "./typed-turns.ts";

interface Place {
  readonly data: string;
  readonly searchRoots: SearchRoots;
  readonly tools: OwnTools;
  readonly settings: () => Settings;
}

/** What the person set for each tool, with their sensitive values beside the settings. */
export function toolsHere(
  data: string,
  env: Given["env"],
  settings: Place["settings"],
  inBackground: boolean,
) {
  const encryption = inBackground
    ? encryptionByFile(data)
    : systemEncryption(safeStorage, process.platform);
  const secrets = toolSecrets(join(data, "provider-secrets.json"), encryption);
  return { secrets, tools: ownTools({ env, settings, secrets }) };
}

interface Given extends Pick<HarnessCallbacks, "quitting" | "deletionFailed"> {
  /** The app's own environment, without the keys kept for Pi. */
  readonly env: Readonly<Record<string, string>>;
  readonly piKeys: Readonly<Record<string, string>>;
  readonly sessions: CodexSessions;
}

export async function runHarness(place: Place, { env, piKeys, ...given }: Given) {
  const { data, settings, tools, searchRoots } = place;
  const at = (now: ToolReading = tools.now()) => ({ searchRoots, tools: now });
  const turns = await fakeTurns(process.env, APPLYCALM_TEST_BUILD);
  const harness = importHarness(turns, env, {
    ...given,
    told: fakeTaskLog(process.env, APPLYCALM_TEST_BUILD),
    heard: fakeReplyLog(process.env, APPLYCALM_TEST_BUILD),
    homeHolds: (home) => homeHolds(data, settings(), home),
    pi: (now) => ({ setup: piSetup(at(now)), keys: piKeys }),
    openCode: (now) => openCodeInstallation(at(now)),
    cli: (id, now) => cliSetup(id, at(now)),
    codex: (now) => codexChosen(data, settings(), at(now)),
  });
  // The typed turns name the reading of the settings, so a turn that waits for an update keeps it.
  const counted = turnsWithTyped.counting(appToolsAtWork.counting(harness), tools.now);
  return tracing(counted, appTraces);
}
