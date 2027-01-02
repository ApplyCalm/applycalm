import { appendFileSync, existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { totalmem } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { addressOf } from "@applycalm/server-contract/address";
import type {
  BaseWindow,
  BrowserWindow,
  Clipboard,
  Dialog,
  MessageBoxOptions,
  MessageBoxReturnValue,
  OpenDialogReturnValue,
  Shell,
} from "electron";
import { type PowerState, readPower } from "../shared/background.ts";
import type { ShowIcon } from "./app-icon.ts";
import { policyPath } from "./managed-policy.ts";
import type { DrawBanner } from "./telling.ts";
import type { Encryption } from "./tool-secrets.ts";

// Activity is held in memory, so a broken workspace cannot interrupt this read.
export function activityCheck(userData: string | undefined) {
  if (userData === undefined) return undefined;
  const marker = join(userData, "workspace", "fail-browser-activity");
  return () => {
    if (existsSync(marker)) throw new Error("Browser activity unavailable");
  };
}

// How often a hidden run looks for the test's answer to a box.
const ANSWER_LOOK_MS = 20;

/**
 * Stands in for the system's message boxes in a hidden run, which draws none (AGENTS.md, rule 1).
 * `folder` gets box-asked, what a box says and on a line of its own what its checkbox offers, and
 * the test writes box-answer, the place of the button it presses, or "return" for the Return key.
 */
export function boxesByFile(folder: string) {
  const asked = join(folder, "box-asked");
  const answer = join(folder, "box-answer");
  const pressed = async (options: MessageBoxOptions): Promise<number> => {
    if (options.signal?.aborted === true) return options.cancelId ?? 0;
    if (!existsSync(answer)) {
      await setTimeout(ANSWER_LOOK_MS);
      return pressed(options);
    }
    const given = readFileSync(answer, "utf8");
    unlinkSync(answer);
    return given === "return" ? (options.defaultId ?? 0) : Number(given);
  };
  return async (
    ...box: readonly [MessageBoxOptions] | readonly [BaseWindow, MessageBoxOptions]
  ): Promise<MessageBoxReturnValue> => {
    const options = box.length === 1 ? box[0] : box[1];
    const offers = options.checkboxLabel ? `\n${options.checkboxLabel}` : "";
    writeFileSync(asked, `${options.message}${offers}`);
    const response = await pressed(options);
    unlinkSync(asked);
    return { response, checkboxChecked: false };
  };
}

/**
 * Stands in for the system's folder chooser in a hidden run, which draws none. The person picks the
 * path the test wrote in chosen-folder of `folder`, or closes the chooser when there is none.
 */
export function folderByFile(folder: string) {
  const file = join(folder, "chosen-folder");
  return async (): Promise<OpenDialogReturnValue> => {
    if (!existsSync(file)) return { canceled: true, filePaths: [] };
    return { canceled: false, filePaths: [readFileSync(file, "utf8")] };
  };
}

/**
 * What a test's computer tells of its power (background.ts): what the test wrote in power.json of
 * `folder`, or nothing. So no test waits because the owner's screen locked meanwhile. Each look
 * adds a line to power-asked, by which a test knows that a check came this far.
 */
export function powerByFile(folder: string): PowerState {
  const file = join(folder, "power.json");
  const told = existsSync(file) ? readFileSync(file, "utf8") : "{}";
  appendFileSync(join(folder, "power-asked"), `${told}\n`);
  return readPower(JSON.parse(told));
}

interface SystemParts {
  readonly clipboard: Pick<Clipboard, "writeText">;
  readonly dialog: Pick<Dialog, "showMessageBox" | "showOpenDialog">;
  readonly shell: Pick<Shell, "openExternal" | "showItemInFolder">;
}

/**
 * Keeps a hidden run from the owner's screen: its boxes and choosers go to files, and a link for the
 * person's browser is written to "opened-links" in `folder`. A file named "no-browser" makes
 * opening fail. What the app copies is written to "copied", and "no-clipboard" makes that fail. A
 * file or folder it shows in the system's file manager is written to "shown-files".
 */
export function hideSystem({ clipboard, dialog, shell }: SystemParts, folder: string): void {
  clipboard.writeText = async (text) => {
    if (existsSync(join(folder, "no-clipboard"))) throw new Error("Nothing copied");
    writeFileSync(join(folder, "copied"), text);
  };
  dialog.showMessageBox = boxesByFile(folder);
  dialog.showOpenDialog = folderByFile(folder);
  shell.openExternal = async (link) => {
    if (existsSync(join(folder, "no-browser"))) throw new Error("No browser opened");
    appendFileSync(join(folder, "opened-links"), `${link}\n`);
  };
  shell.showItemInFolder = (path) => appendFileSync(join(folder, "shown-files"), `${path}\n`);
}

/**
 * Stands in for the system's notifications in a hidden run, which draws none on the owner's screen.
 * `folder` gets a line of notices.jsonl for each: its title, its words and whether it makes a
 * sound. The test writes notice-press, the id of the application whose notification it presses, or
 * "several" for the one about more than one.
 */
export function noticesByFile(folder: string): DrawBanner {
  const drawn = join(folder, "notices.jsonl");
  const pressed = join(folder, "notice-press");
  return ({ title, body, application }, sound, press) => {
    appendFileSync(drawn, `${JSON.stringify({ title, body, sound })}\n`);
    const about = String(application ?? "several");
    const look = setInterval(() => {
      if (!existsSync(pressed) || readFileSync(pressed, "utf8") !== about) return;
      unlinkSync(pressed);
      press();
    }, ANSWER_LOOK_MS);
    return { close: () => clearInterval(look) };
  };
}

/**
 * Stands in for the icon of an app with its window closed in a hidden run, which puts none in the
 * owner's menu bar. `folder` gets app-icon, the words of its two items, for as long as it shows.
 * The test writes icon-press, "open" or "quit".
 */
export function iconByFile(folder: string): ShowIcon {
  const shown = join(folder, "app-icon");
  const pressed = join(folder, "icon-press");
  return ({ open, quit }, presses) => {
    writeFileSync(shown, `${open}\n${quit}`);
    const look = setInterval(() => {
      if (!existsSync(pressed)) return;
      const item = readFileSync(pressed, "utf8");
      if (item !== "open" && item !== "quit") return;
      unlinkSync(pressed);
      presses[item]();
    }, ANSWER_LOOK_MS);
    return {
      remove: () => {
        clearInterval(look);
        unlinkSync(shown);
      },
    };
  };
}

type Ghost = Pick<
  BrowserWindow,
  | "setFocusable"
  | "setIgnoreMouseEvents"
  | "setOpacity"
  | "setShape"
  | "setSkipTaskbar"
  | "showInactive"
>;

/**
 * Keeps a hidden run's window from the person. Chromium on Windows and Linux draws no tab of a window
 * that is hidden, so there the window shows with no page to see, lets every click through and never
 * takes the keyboard. On Linux its title bar stays in sight.
 */
export function keepUnseen(window: Ghost, platform: NodeJS.Platform = process.platform): void {
  if (platform === "win32") window.setOpacity(0);
  // `setOpacity` changed nothing on X11 or on Wayland. A test's window is on X11 (tests/e2e/app.ts),
  // where a page cut to one dot still draws.
  else if (platform === "linux") window.setShape([{ x: 0, y: 0, width: 1, height: 1 }]);
  else return;
  window.setIgnoreMouseEvents(true);
  window.setSkipTaskbar(true);
  // Alt+Tab would else give it the keys of whoever works there.
  window.setFocusable(false);
  window.showInactive();
}

const inKey = (bytes: Buffer) => Buffer.from(bytes.map((byte) => byte ^ 0x5a));

/**
 * Stands in for the system's key store in a hidden run, which must not open the owner's. A file named
 * "no-encryption" in `folder` takes it away, and what it encrypts opens only while it is there.
 */
export function encryptionByFile(folder: string): Encryption {
  const available = () => !existsSync(join(folder, "no-encryption"));
  const needed = () => {
    if (!available()) throw new Error("No encryption");
  };
  return {
    available,
    there: async () => available(),
    encrypt: (text) => (needed(), inKey(Buffer.from(text)).toString("base64")),
    decrypt: (text) => (needed(), inKey(Buffer.from(text, "base64")).toString("utf8")),
  };
}

/** How the end-to-end tests run the app: hidden, and in a folder of their own. */
export interface TestRun {
  readonly background: boolean;
  readonly userData: string | undefined;
  /**
   * Where the main process fails on cue, so a test sees what an error nothing catches does
   * (ARCHITECTURE §9): as the app starts, or at each move of its page to another of its pages.
   */
  readonly fail: "start" | "moves" | undefined;
  /**
   * The folder that stands in for the PATH, the home folder and the application folders when
   * Settings looks for providers' tools, so a test never runs the person's own.
   */
  readonly providerRoot: string | undefined;
  /**
   * The sites of this computer, each a scheme, a host and a port, that the agent may open and
   * read as the public web: the test's own form servers (ARCHITECTURE §4.4).
   */
  readonly localSites: readonly string[];
  /**
   * Where phones reach this computer, in place of its addresses on the owner's network. A test
   * build with none is on no network, so a test never makes the firewall ask. Asked at each look, as
   * a test can change them while the app runs.
   */
  readonly phoneAddresses: (() => readonly string[]) | undefined;
  /** An organisation's settings file: this computer's own, or in a test build the one it names. */
  readonly policyFile: string | undefined;
}

const wordsOf = (value: string | undefined): string[] =>
  (value ?? "").split(/\s+/).filter((word) => word !== "");

const failOf = (cue: string | undefined): TestRun["fail"] =>
  cue === "start" || cue === "moves" ? cue : undefined;

const folderOf = (value: string | undefined): string | undefined =>
  value === undefined || value === "" ? undefined : value;

/**
 * Reads the variables the end-to-end tests set, in a test build only. A person's build ignores
 * them, so a variable another program left set cannot move the folder that holds the person's
 * data.
 */
export function testRun(
  env: Readonly<Record<string, string | undefined>>,
  testBuild: boolean,
): TestRun {
  if (!testBuild) {
    return {
      background: false,
      userData: undefined,
      fail: undefined,
      providerRoot: undefined,
      localSites: [],
      phoneAddresses: undefined,
      policyFile: policyPath(process.platform),
    };
  }
  return {
    background: env["APPLYCALM_BACKGROUND"] === "1",
    userData: folderOf(env["APPLYCALM_USER_DATA"]),
    fail: failOf(env["APPLYCALM_FAIL"]),
    providerRoot: folderOf(env["APPLYCALM_PROVIDER_ROOT"]),
    localSites: wordsOf(env["APPLYCALM_LOCAL_SITES"]),
    phoneAddresses: () => wordsOf(env["APPLYCALM_PHONE_ADDRESSES"]),
    policyFile: folderOf(env["APPLYCALM_POLICY_FILE"]),
  };
}

// No request goes to this port (posting-request.ts), so nothing answers there.
const NO_SYSTEMS = "http://127.0.0.1:1";

/**
 * Where a test build finds the systems whose job lists the scout reads: at the test's own server, or
 * nowhere, so no test ever asks a live one. A person's build gives undefined and asks the systems.
 */
export const systemsStandIn = (
  env: Readonly<Record<string, string | undefined>>,
  testBuild: boolean,
): string | undefined => {
  if (!testBuild) return undefined;
  return folderOf(env["APPLYCALM_JOB_SYSTEMS"]) ?? NO_SYSTEMS;
};

/**
 * The settings file by which a test build finds the versions of the app at the test's own server. With
 * none it looks for no update, so no test ever asks GitHub.
 */
export const updateFeed = (
  env: Readonly<Record<string, string | undefined>>,
  testBuild: boolean,
): string | undefined => (testBuild ? folderOf(env["APPLYCALM_UPDATE_FEED"]) : undefined);

/**
 * The address of ApplyCalm's own server that this build was given, or nothing. A test build has that
 * of the test's own, so no test ever calls a live one.
 */
export const serverOf = (
  env: Readonly<Record<string, string | undefined>>,
  testBuild: boolean,
  built: string,
): string | undefined => addressOf(testBuild ? env["APPLYCALM_SERVER"] : built);

/** What the system calls this computer, or in a test build a made-up name, which no picture of a test
 * has to hide. */
export const hostOf = (
  env: Readonly<Record<string, string | undefined>>,
  testBuild: boolean,
  own: string,
): string => (testBuild ? (folderOf(env["APPLYCALM_COMPUTER_NAME"]) ?? own) : own);

/** The bytes of memory this computer has, or in a test build those the test plays. */
export const memoryOf = (
  env: Readonly<Record<string, string | undefined>>,
  testBuild: boolean,
): number => (testBuild && Number(env["APPLYCALM_MEMORY"] ?? "")) || totalmem();

/** How long a provider's sign-in may take in a test, which cannot wait the whole ten minutes. */
export function signInLimit(
  env: Readonly<Record<string, string | undefined>>,
  testBuild: boolean,
): { readonly limitMs?: number } {
  const limitMs = testBuild ? Number(env["APPLYCALM_SIGN_IN_MS"] ?? "") : 0;
  return limitMs > 0 ? { limitMs } : {};
}

/** How long Undo's minute lasts in a test that can't wait for it, or nothing (undo-pages.ts). */
export const undoLasts = (
  env: Readonly<Record<string, string | undefined>>,
  testBuild: boolean,
): number | undefined =>
  testBuild ? Number(env["APPLYCALM_UNDO_MS"] ?? "") || undefined : undefined;
