// Hears the "Open in ApplyCalm" links the system hands the app, and gives the page the address one
// carries (ARCHITECTURE §9). Any web page can send one, so shared/job-link.ts reads it first.
import { afterEveryBox } from "@applycalm/browser-engine/boxes";
import { agentPresses, pressesIn } from "@applycalm/browser-engine/presses";
import { app, type BrowserWindow, type WebContents } from "electron";
import { Schema } from "effect";
import {
  JOB_BOOKMARK,
  type JobLink,
  jobLinkIn,
  keepLink,
  LINK_CHANNELS,
  LINK_SCHEME,
  readJobLink,
} from "../shared/job-link.ts";
import { handovers } from "./command/handover.ts";
import { handoverIn } from "./command/words.ts";
import { handle } from "./ipc.ts";
import { copied } from "./open-link.ts";
import { isInstalled } from "./update-place.ts";

interface ServedLinks {
  /** Brings the window to the front, as the person's press on the bookmark asks. */
  readonly toFront: () => void;
  readonly failed: (error: unknown) => void;
}

export interface JobLinks {
  /** Serves the page's calls, and tells `window`'s page of each new link. */
  readonly serve: (window: BrowserWindow, served: ServedLinks) => void;
}

interface KeysInApp {
  /** Keeps the keyboard out of every tab, until the person's next press. */
  readonly hold: () => void;
  /** Names the app's own page, which holds the keyboard meanwhile. */
  readonly own: (page: WebContents) => void;
}

/**
 * A page that opens in a tab takes the keyboard by itself, and an Enter meant for the browser would
 * press its Submit. So after a link the tabs give it back, until the person presses a key, the
 * mouse or a finger in the app's own page, or the mouse or a finger in a tab.
 */
function keysInApp(): KeysInApp {
  let held = false;
  let own: WebContents | undefined;
  const pressedIn = (page: WebContents) => {
    if (!held || agentPresses(page)) return;
    held = false;
    // The keyboard may have gone back to the app as this press began.
    if (page !== own) page.focus();
  };
  const giveBack = () => {
    if (held && own?.isDestroyed() === false) own.focus();
  };
  app.on("web-contents-created", (_event, page) => {
    // In a turn of its own, as the system is still moving the keyboard here.
    page.on("focus", () => {
      if (page !== own) setImmediate(() => afterEveryBox(giveBack));
    });
    page.on("before-input-event", (event) => {
      if (held && page !== own && !agentPresses(page)) event.preventDefault();
    });
    page.on("before-mouse-event", (event, mouse) => {
      if (pressesIn(event, mouse)) pressedIn(page);
    });
    // A finger on the screen makes no mouse event here.
    page.on("input-event", (_input, { type }) => {
      if (type === "touchStart") pressedIn(page);
    });
  });
  return {
    hold: () => {
      held = true;
    },
    own: (page) => {
      own = page;
      page.on("before-input-event", (event, key) => {
        // A key held down since the browser is no press here.
        if (!key.isAutoRepeat && pressesIn(event, key)) pressedIn(page);
      });
    },
  };
}

/**
 * Hears links from now on. macOS sends one before the app is ready when the link started it, so
 * this runs as the main file loads. Windows and Linux start a program with the link among its
 * `words`, and Electron hands the words of a second start to the first. So does a message of the
 * command line tool, which waits until the app is open.
 */
export function hearJobLinks(words: readonly string[]): JobLinks {
  // The link the page has not taken, which waits for a window or a reload.
  let waiting = jobLinkIn(words);
  let tell: (() => void) | undefined;
  const keys = keysInApp();
  if (waiting !== undefined) keys.hold();
  const heard = (link: JobLink) => {
    waiting = keepLink(waiting, link);
    keys.hold();
    tell?.();
  };
  app.on("open-url", (event, link) => {
    event.preventDefault();
    heard(readJobLink(link));
  });
  app.on("second-instance", (_event, started, _folder, data) => {
    const message = handoverIn(data);
    // The words of a message from the command line tool may name a link themselves.
    const link = message === undefined ? jobLinkIn(started) : undefined;
    if (message !== undefined) handovers.came(message);
    else if (link !== undefined) heard(link);
  });
  return {
    serve: (window, { toFront, failed }) => {
      // A second start brings the first one forward, and one with a link does so in its own time.
      // One with a message from the command line tool leaves the window where it is.
      app.on("second-instance", (_event, started, _folder, data) => {
        if (handoverIn(data) === undefined && jobLinkIn(started) === undefined) toFront();
      });
      tell = () => {
        if (window.isDestroyed()) return;
        window.webContents.send(LINK_CHANNELS.came);
        // An Enter meant for the browser would answer a site's "Are you sure?" with OK.
        afterEveryBox(() => {
          if (window.isDestroyed()) return;
          // A tab may hold the keyboard, with an employer's Submit under it, so the app's own page
          // gets it before the window comes forward.
          window.webContents.focus();
          toFront();
        });
      };
      // The page lets go of what has the focus before it takes the link. No press reaches it sooner.
      window.webContents.on("before-input-event", (event, { type }) => {
        if (waiting !== undefined && type === "keyDown") event.preventDefault();
      });
      keys.own(window.webContents);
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
// installer cannot. A copy it did not install, as of a test, never writes to this computer's registry.
const registersItself = (): boolean =>
  process.platform === "win32" && isInstalled(process.execPath);
