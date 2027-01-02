// What a test can ask of the app it starts, beside the values it reads from its environment.
import type { TAILSCALE_HERE } from "./close-words.ts";

/** The test's own server, which answers in place of the systems whose job lists are read. */
interface SystemsCue {
  readonly APPLYCALM_JOB_SYSTEMS?: string;
}

export interface StartOptions {
  /** What else the app is started with, such as a link the system hands it. */
  readonly words?: readonly string[];
  readonly preserveTabScheme?: boolean;
  /** A site that is this computer, and no other site is found then. */
  readonly siteHere?: string;
  /** A file that starts the main process in place of the packed app's own. */
  readonly main?: string;
  /** Draws without the graphics card, as a virtual Mac does, such as those CI runs on. */
  readonly withoutGpu?: boolean;
}

/** Sends `site` to this computer, and finds no other site. */
const resolverRules = (site: string): string =>
  `--host-resolver-rules=MAP ${site} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`;

/** What Chromium is started with for these options. */
export const switchesOf = (
  siteHere: StartOptions["siteHere"],
  withoutGpu: StartOptions["withoutGpu"],
): string[] => [
  ...(siteHere === undefined ? [] : [resolverRules(siteHere)]),
  ...(withoutGpu === true ? ["--disable-gpu"] : []),
];

/** Where the test build fails on cue (test-run.ts). */
export interface Cues extends SystemsCue {
  /** Use a scripted CLI from the test's provider root for a complete turn. */
  readonly APPLYCALM_FAKE_HARNESS?: "";
  readonly HOME?: string;
  readonly OPENAI_API_KEY?: "synthetic";
  readonly MISTRAL_API_KEY?: "synthetic";
  readonly APPLYCALM_FAIL?: "start" | "moves";
  /** The file of an organisation that set up this app. Without it the app has none. */
  readonly APPLYCALM_POLICY_FILE?: string;
  readonly CODEX_HOME?: string;
  /** Where phones reach the app. Without it the app is on no network. Nothing answers at the address
   * on Tailscale, which is made up (close-words.ts). */
  readonly APPLYCALM_PHONE_ADDRESSES?: `127.0.0.1${"" | " ::1"}${"" | ` ${typeof TAILSCALE_HERE}`}`;
  /** How long a provider's sign-in may take, in milliseconds. */
  readonly APPLYCALM_SIGN_IN_MS?: string;
  /** How long Undo can bring back an archived application, in milliseconds (undo-pages.ts). */
  readonly APPLYCALM_UNDO_MS?: string;
  /** Where the app finds its own newer version. Without it, it looks for none (update-site.ts). */
  readonly APPLYCALM_UPDATE_FEED?: string;
  /** The test's own server in place of ApplyCalm's, which a test build otherwise knows none of. */
  readonly APPLYCALM_SERVER?: string;
  /** What the app takes as the system's name for this computer. */
  readonly APPLYCALM_COMPUTER_NAME?: string;
  /** The app's one file, which its own update replaces. */
  readonly APPIMAGE?: string;
  /** The bytes of memory of the computer the test plays, by which pages stay open. */
  readonly APPLYCALM_MEMORY?: string;
}
