// Hears the "Open in ApplyCalm" links the system hands the app, and gives the page the address one
// carries (ARCHITECTURE §9). Any web page can send one, so shared/job-link.ts reads it first.
import { app, type BrowserWindow } from "electron";
import { Schema } from "effect";
import {
  JOB_BOOKMARK,
  type JobLink,
  jobLinkIn,
  LINK_CHANNELS,
  LINK_SCHEME,
  readJobLink,
} from "../shared/job-link.ts";
import { handle } from "./ipc.ts";
import { copied } from "./open-link.ts";

interface ServedLinks {
  /** Brings the window to the front, as the person's press on the bookmark asks. */
  readonly toFront: () => void;
  readonly failed: (error: unknown) => void;
}

export interface JobLinks {
  /** Serves the page's calls, and tells `window`'s page of each new link. */
  readonly serve: (window: BrowserWindow, served: ServedLinks) => void;
}

/**
 * Hears links from now on. macOS sends one before the app is ready when the link started it, so
 * this runs as the main file loads. Windows and Linux start a program with the link among its
 * `words`, and Electron hands the words of a second start to the first.
 */
export function hearJobLinks(words: readonly string[]): JobLinks {
  // The latest link the page has not taken, which waits for a window, a set-up or a reload.
  let waiting = jobLinkIn(words);
  let tell: (() => void) | undefined;
  const heard = (link: JobLink) => {
    waiting = link;
    tell?.();
  };
  app.on("open-url", (event, link) => {
    event.preventDefault();
    heard(readJobLink(link));
  });
  app.on("second-instance", (_event, started) => {
    const link = jobLinkIn(started);
    if (link !== undefined) heard(link);
  });
  return {
    serve: (window, { toFront, failed }) => {
      // A second start brings the first one forward, and one with a link does so in its own time.
      app.on("second-instance", (_event, started) => {
        if (jobLinkIn(started) === undefined) toFront();
      });
      tell = () => {
        if (window.isDestroyed()) return;
        toFront();
        window.webContents.send(LINK_CHANNELS.came);
      };
      handle(window, LINK_CHANNELS.take, Schema.Undefined, () => {
        const link = waiting ?? null;
        waiting = undefined;
        return link;
      });
      handle(window, LINK_CHANNELS.copyBookmark, Schema.Undefined, () => copied(JOB_BOOKMARK));
      if (registersItself() && !app.setAsDefaultProtocolClient(LINK_SCHEME))
        failed(new Error("Windows did not let ApplyCalm open its job links"));
    },
  };
}

// The Mac app and the Linux package name the scheme themselves (pack-config.ts), and the Windows
// installer cannot. A test or a development build never writes to this computer's registry.
const registersItself = (): boolean =>
  process.platform === "win32" && app.isPackaged && !APPLYCALM_TEST_BUILD && !APPLYCALM_DEV_BUILD;
