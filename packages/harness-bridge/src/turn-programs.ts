// The programs a turn's harness starts, told to whoever may have to end them by force when they
// don't answer a stop (ARCHITECTURE §3.7).
import { type ChildProcess, type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { Context } from "effect";

export interface ToldPrograms {
  /** Hears of each program as it starts. It leads a process group of its own, but on Windows. */
  readonly started: (child: ChildProcess) => void;
}

/** What hears of a turn's programs. Nothing does where no turn runs, as for a list of models. */
export const TurnPrograms = Context.Reference<ToldPrograms | undefined>("applycalm/TurnPrograms", {
  defaultValue: () => undefined,
});

interface Program {
  readonly program: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly windowsHide?: boolean;
}

/** Starts a harness's program, in a group of its own when `told` may end it with all it starts. */
export function spawnTold(
  { program, args, cwd, env, windowsHide = false }: Program,
  told: ToldPrograms | undefined,
): ChildProcessWithoutNullStreams {
  const detached = told !== undefined && process.platform !== "win32";
  const child = spawn(program, args, { cwd, env, windowsHide, detached, stdio: "pipe" });
  told?.started(child);
  return child;
}
