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

interface Start {
  readonly program: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
}

const readAt = ({ program, args, cwd, env }: Start) =>
  Effect.scoped(
    Effect.gen(function* () {
      const transport = yield* startCodex({ program, args: probeLaunchArguments(args), cwd, env });
      const client = yield* makeCodexClient(transport, lockedAnswer);
      return yield* readDestination(client, { cwd, env });
    }),
  ).pipe(Effect.timeout(READ_MS));

type Services = Pick<
  SettingsInfoServices,
  "data" | "settings" | "tools" | "searchRoots" | "runsDir" | "quitting"
> & { readonly signIns: Pick<SettingsInfoServices["signIns"], "sessions"> };

/** Where the Codex of `account` sends its runs. It fails when that Codex does not say. */
export async function codexDestination(
  services: Services,
  account: string | null,
  stopped: AbortSignal,
): Promise<Provider> {
  const { binaryPath } = codexConfig(services, account);
  if (binaryPath === null) throw new CodexNotFound({ message: "No Codex on this computer." });
  const env = await envOf(services, account);
  const folder = env && (await folderOf(env));
  // An account's folder must still be the one the person chose, as in codex-overview.ts.
  if (!env || !folder || (account !== null && env["CODEX_HOME"] !== folder.home))
    throw new UnusableHome();
  // Codex makes its default folder itself, and takes no CODEX_HOME that is not there.
  const { CODEX_HOME: _home, ...profile } = env;
  await mkdir(services.runsDir, { recursive: true });
  const cwd = await mkdtemp(join(services.runsDir, "destination-"));
  try {
    const signal = AbortSignal.any([services.quitting, stopped]);
    const home = folder.missing ? {} : { CODEX_HOME: folder.home };
    const { args } = services.tools.for(account).typed("codex");
    const read = readAt({ program: binaryPath, args, cwd, env: { ...profile, ...home } });
    const { sessions } = services.signIns;
    return await Effect.runPromise(sessions.during(folder.home, read), { signal });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
