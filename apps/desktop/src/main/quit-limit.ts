// The end of a quit on a Mac. Chromium waits there for small files of its own, on threads that
// macOS gives no time while the computer is busy, and for some of them without an end (Next 117).
// The sites' cookies and page storage are on the disk before it (sites-saved.ts).
import { spawn } from "node:child_process";
import { app } from "electron";
import { LIMIT_S, LIMIT_SIGNAL } from "./limit-end.ts";

// It ends the app only while that is still its parent, so never another program with that number.
// Each step needs the one before, so a sleep that is cut short ends the watch and not the app.
const WATCH = `ours() { [ "$(/bin/ps -o ppid= -p $$)" -eq "$1" ]; }
/bin/sleep "$2" && ours "$1" && kill -s "$3" "$1" &&
  /bin/sleep 1 && ours "$1" && kill -s KILL "$1"`;

/**
 * Ends the app once Chromium has kept it open for `LIMIT_S` seconds after its quit, if the sites'
 * cookies and page storage were `saved` by then. A save that failed or took too long sets no limit,
 * and neither does a second copy, which opened no session.
 */
export function limitQuit(saved: () => boolean): void {
  if (process.platform !== "darwin") return;
  app.on("quit", (_event, code) => {
    // A failed start ends with a code of its own, which an end from outside would take away.
    if (code !== 0 || !saved()) return;
    const given = [String(process.pid), String(LIMIT_S), LIMIT_SIGNAL.slice("SIG".length)];
    // A group of its own, as a stop of the app's group would end the watch with it. It gets none of
    // the person's variables, which can hold keys.
    const watch = spawn("/bin/sh", ["-c", WATCH, "quit-limit", ...given], {
      cwd: "/",
      detached: true,
      stdio: "ignore",
      env: {},
    });
    // With no watch the quit ends when Chromium ends it.
    watch.on("error", () => undefined);
    watch.unref();
  });
}
