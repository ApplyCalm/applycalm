// Which programs were in front on a Windows PC while a test file ran. Without a screen, as over SSH,
// none ever is, and then this says nothing of the app.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { powershell } from "../../src/main/windows-tools.ts";

const CALLS = [
  "IntPtr GetForegroundWindow()",
  "uint GetWindowThreadProcessId(IntPtr w, out uint p)",
]
  .map((call) => `[DllImport("user32.dll")] public static extern ${call};`)
  .join(" ");
// Ends by itself with the program of the tests, however that ends.
const LOOKS = [
  "$ErrorActionPreference = 'Stop'",
  `Add-Type -Namespace Test -Name Front -MemberDefinition '${CALLS}'`,
  "[Console]::WriteLine('looks')",
  `while (Get-Process -Id ${String(process.pid)} -ErrorAction SilentlyContinue) {
    $id = 0
    [void][Test.Front]::GetWindowThreadProcessId([Test.Front]::GetForegroundWindow(), [ref]$id)
    if ($id) { [Console]::WriteLine((Get-Process -Id $id -ErrorAction SilentlyContinue).Path) }
    Start-Sleep -Milliseconds 100
  }`,
].join("; ");

/** Begins to look, and gives what ends that and tells the path of each program that was in front. */
export async function looksAtFront(): Promise<() => readonly string[]> {
  const words = ["-NoProfile", "-NonInteractive", "-Command", LOOKS];
  const looker = spawn(powershell(process.env), words, {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let [seen, failed] = ["", ""];
  looker.stderr.on("data", (chunk: Buffer) => (failed += chunk.toString()));
  looker.stdout.on("data", (chunk: Buffer) => (seen += chunk.toString()));
  await Promise.race([once(looker.stdout, "data"), once(looker, "exit")]);
  return () => {
    const stopped = looker.exitCode !== null || looker.signalCode !== null;
    looker.kill();
    if (stopped || !seen.startsWith("looks")) throw new Error(`Nothing looked: ${failed}`);
    return [...new Set(seen.split(/\r?\n/u).slice(1).filter(Boolean))];
  };
}
