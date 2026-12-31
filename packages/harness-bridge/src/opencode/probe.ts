import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { Effect } from "effect";
import { acpModels, AcpFailure } from "../acp/client.ts";
import {
  OPENCODE_LEVELS,
  openCodeArguments,
  openCodeEnvironment,
  type OpenCodeLaunch,
  windowsPolicy,
} from "./lockdown.ts";
import { directProviders, eligibleModels, keylessSearch, type ModelSource } from "./models.ts";

const exec = promisify(execFile);
export type Installation = Omit<OpenCodeLaunch, "configDir"> & {
  /** The person's own variables, for a turn with their own setup (own-setup.ts). */
  readonly env?: Readonly<Record<string, string>>;
  /** The turn runs with the person's own tools, servers and settings, and asks them before it acts. */
  readonly ownSetup?: boolean;
};

export function launchFor(setup: Installation, cwd: string, source: ModelSource): OpenCodeLaunch {
  // A public catalog must never inherit a Console sign-in, even if the user has credits.
  return {
    program: setup.program,
    path: setup.path,
    configDir: join(cwd, "config"),
    home: join(cwd, "home"),
    ...(setup.typed ? { typed: setup.typed } : {}),
    ...(source === "direct"
      ? { dataHome: setup.dataHome ?? join(setup.home, ".local", "share") }
      : {}),
  };
}

export const checkPolicy = Effect.tryPromise({
  try: async (signal) => {
    if (process.platform !== "win32") return;
    const system = process.env["SystemRoot"];
    if (!system) throw new Error("System folder missing");
    const { stdout } = await exec(
      join(system, "System32", "reg.exe"),
      ["query", "HKLM\\SOFTWARE\\Policies", "/reg:64"],
      { timeout: 5000, signal, windowsHide: true },
    );
    if (windowsPolicy(stdout)) throw new Error("Managed OpenCode");
  },
  catch: () => new AcpFailure({ step: "policy" }),
});

export const connections = (launch: OpenCodeLaunch, cwd: string) =>
  Effect.tryPromise({
    try: async (signal) => {
      const { stdout } = await exec(
        launch.program,
        ["auth", "list", "--format", "json", "--standalone"],
        {
          cwd,
          env: openCodeEnvironment(launch),
          timeout: 15000,
          signal,
          windowsHide: true,
        },
      );
      const typed = Object.keys(launch.typed?.variables ?? {});
      return { keys: directProviders(stdout, typed), keyless: keylessSearch(stdout) };
    },
    catch: () => new AcpFailure({ step: "sign-in" }),
  });

export const inspectOpenCode = (
  setup: Installation,
  runs: string,
  source: ModelSource,
  deletionFailed?: () => void,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* checkPolicy;
      const cwd = yield* Effect.acquireRelease(
        Effect.promise(() => mkdtemp(join(runs, "opencode-"))),
        (dir) => Effect.promise(() => rm(dir, { recursive: true, force: true })),
      );
      const launch = launchFor(setup, cwd, source);
      yield* Effect.promise(() => mkdir(launch.configDir, { mode: 0o700 }));
      const keys = source === "free" ? [] : (yield* connections(launch, cwd)).keys;
      if (source === "direct" && !keys.length) return [];
      return yield* acpModels(
        {
          program: launch.program,
          cwd,
          args: openCodeArguments(launch),
          env: openCodeEnvironment(launch),
          levels: OPENCODE_LEVELS,
        },
        { deletionFailed, offered: (models) => eligibleModels(source, models, keys) },
      );
    }),
  );
