// Starts the app again once this process has ended: after an update that failed, a restore or a start
// with an empty workspace.
import type { App } from "electron";
import { withoutJobLinks } from "../shared/job-link.ts";
import { inAppImage } from "./update-place.ts";

type Started = Pick<NodeJS.Process, "argv" | "env" | "execPath">;

/**
 * The program and the words to start again with. An AppImage's program lies in a mount that goes
 * with this process, so the file the person opened starts in its place. A job's link among the words
 * did its work once a page had it, and `keepsLink` says that none had.
 */
export function againWith({ argv, env, execPath }: Started, link: "spent" | "keepsLink" = "spent") {
  const words = argv.slice(1);
  return {
    execPath: (inAppImage(env, execPath) && env["APPIMAGE"]) || execPath,
    args: link === "keepsLink" ? words : withoutJobLinks(words),
  };
}

/** Has the system start `app` again as this process exits. */
export const startAgain = (app: Pick<App, "relaunch">, link?: "keepsLink"): void =>
  app.relaunch(againWith(process, link));
