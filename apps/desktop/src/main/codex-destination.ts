// Reads where the Codex of an account sends its runs now, before a helper on it gets anything
// (ARCHITECTURE §3.7). The answer is Codex's own, as its settings can change at any time.
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { makeCodexClient } from "@applycalm/harness-bridge/codex/client";
import { readDestination } from "@applycalm/harness-bridge/codex/destination";
import { lockedAnswer, probeLaunchArguments } from "@applycalm/harness-bridge/codex/lockdown";
import { CodexNotFound } from "@applycalm/harness-bridge/codex/probe";
import { startCodex } from "@applycalm/harness-bridge/codex/process";
import type { Provider } from "@applycalm/harness-bridge/codex/provider";
import { Effect } from "effect";
import { codexConfig, envOf } from "./codex-overview.ts";
import { folderOf, UnusableHome } from "./codex-sessions.ts";
import type { SettingsInfoServices } from "./settings-ipc.ts";

// As long as Settings waits for its own check of a Codex.
const READ_MS = 15_000;

const readAt = (program: string, cwd: string, env: Readonly<Record<string, string>>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const transport = yield* startCodex({ program, args: probeLaunchArguments(), cwd, env });
      const client = yield* makeCodexClient(transport, lockedAnswer);
      return yield* readDestination(client, { cwd, env });
    }),
  ).pipe(Effect.timeout(READ_MS));

type Services = Pick<
  SettingsInfoServices,
  "data" | "settings" | "codexEnv" | "searchRoots" | "runsDir" | "quitting"
> & { readonly signIns: Pick<SettingsInfoServices["signIns"], "sessions"> };

/** Where the Codex of `account` sends its runs. It fails when that Codex does not say. */
export async function codexDestination(
  services: Services,
  account: string | null,
  stopped: AbortSignal,
): Promise<Provider> {
  const { binaryPath } = codexConfig(services);
  if (binaryPath === null) throw new CodexNotFound({ message: "No Codex on this computer." });
  const env = await envOf(services, account);
  const folder = env && (await folderOf(env));
  if (!env || !folder || folder.missing) throw new UnusableHome();
  await mkdir(services.runsDir, { recursive: true });
  const cwd = await mkdtemp(join(services.runsDir, "destination-"));
  try {
    const signal = AbortSignal.any([services.quitting, stopped]);
    const read = readAt(binaryPath, cwd, { ...env, CODEX_HOME: folder.home });
    const { sessions } = services.signIns;
    return await Effect.runPromise(sessions.during(folder.home, read), { signal });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
