// A vendor's program and every program it starts, in a process group of their own, so ApplyCalm can
// end all of them at once.
import { type ChildProcess, execFile } from "node:child_process";
import { endTree } from "./windows-tools.ts";

/** The system a program runs on, and the environment it was started in. */
interface Started {
  readonly platform: NodeJS.Platform;
  readonly env: Readonly<Record<string, string>>;
}

/** Ends a program and all it started. Windows has no groups and no signal that asks first. */
export function endGroup(
  child: ChildProcess,
  { platform, env }: Started,
  signal: "SIGTERM" | "SIGKILL" = "SIGKILL",
): void {
  if (child.pid === undefined) {
    child.kill();
    return;
  }
  if (platform === "win32") {
    const { command, args } = endTree(env, child.pid);
    // taskkill fails for a program that has just ended, and for one it may not end.
    execFile(command, args, { env }, (error) => error !== null && child.kill());
    return;
  }
  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : undefined;
    // The group is gone once every program in it has ended.
    if (code === "ESRCH") return;
    // A Mac answers EPERM for a group whose first program has ended but is not yet reaped.
    if (code === "EPERM") {
      child.kill(signal);
      return;
    }
    throw error;
  }
}
