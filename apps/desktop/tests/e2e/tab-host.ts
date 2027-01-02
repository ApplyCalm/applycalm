// An Electron main of its own for the tests that read and act on a real tab: APPLYCALM_TAB_RUN names
// the run (tab-host-run.ts). It imports Electron alone and loads the run's file itself, because a
// main file that fails to load makes Electron's default app take the focus and wait behind an error
// box. Any failure here exits with 1 and shows nothing (AGENTS.md, rule 1).
import { app } from "electron";

const fail = (cause: unknown): void => {
  console.error(cause);
  app.exit(1);
};
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);

/** LinkedIn's host, whose frame and page the run reads, served by the local form server. */
const LINKEDIN = "www.linkedin.com";
/** A made-up host of the person's own network, served by the local form server (tab-public.ts). */
const INTRANET = "intranet.example";

const userData = process.env["APPLYCALM_USER_DATA"];
const page = process.env["APPLYCALM_TAB_URL"];
const result = process.env["APPLYCALM_RESULT"];
const run = process.env["APPLYCALM_TAB_RUN"];
/** Where to note the pictures of a viewer on every tab, when the test wants one (tab-watched.ts). */
const watched = process.env["APPLYCALM_TAB_WATCHED"];
if (process.platform === "darwin") app.setActivationPolicy("accessory");

/** The runs of the phone's pictures of a tab, from the engine's own stream and past it. */
async function picturesRun(name: string, at: { page: string; result: string }): Promise<void> {
  if (name === "phone-stream") return (await import("./tab-phone-stream.ts")).phoneStreamOfTab(at);
  if (name === "phone-stream-ends") return (await import("./tab-phone-ends.ts")).phoneEndsOfTab(at);
  if (name === "phone-stream-held") return (await import("./tab-phone-held.ts")).phoneHeldOfTab(at);
  if (name === "phone-stream-quits")
    return (await import("./tab-phone-ends.ts")).phoneQuitsOfTab(at);
  if (name === "phone-stream-taps") return (await import("./tab-phone-taps.ts")).phoneTapsOfTab(at);
  const pictures = await import("./tab-phone-pictures.ts");
  if (name === "phone-pictures") return pictures.phonePicturesOfTab(at);
  throw new Error(`tab-host has no run ${name}`);
}

/**
 * No page draws its boxes on the screen, the `local` sites count as public ones, and a viewer
 * watches every tab when the test wants one.
 */
async function readyFor(local: readonly string[]): Promise<void> {
  (await import("./page-boxes.ts")).drawNoBox();
  // A run of the phone places its windows itself (tab-phone.ts).
  if (run?.startsWith("phone-") !== true) {
    const { keepUnseen } = await import("../../src/main/test-run.ts");
    app.on("browser-window-created", (_event, window) => keepUnseen(window));
  }
  (await import("@applycalm/browser-engine/guard/public")).allowLocalSites(local);
  if (watched !== undefined) (await import("./tab-watched.ts")).watchEveryTab(watched);
}

/** The runs of what stays on the computer of a tab: its browser profile and its recording. */
async function keptRun(name: "profiles" | "recorded", at: { page: string; result: string }) {
  if (name === "profiles") return (await import("./tab-profiles.ts")).profilesOfTab(at);
  return (await import("./tab-recorded.ts")).recordedOfTab(at);
}

/** The runs on a modern ATS form, each on a tab of its own. */
async function atsRun(name: string, at: { page: string; result: string }): Promise<void> {
  const ats = await import("./tab-ats.ts");
  if (name === "ats") return ats.atsOfTab(at);
  if (name === "ats-traps") return ats.atsTrapsOfTab(at);
  if (name === "ats-private") return ats.atsPrivateOfTab(at);
  if (name === "ats-buttons") return ats.atsButtonsOfTab(at);
  throw new Error(`tab-host has no run ${name}`);
}

/** The runs in forms that send something as they are typed in, each on a tab of its own. */
async function typedRun(name: string, at: { page: string; result: string }): Promise<void> {
  const typed = await import("./tab-typed-sends.ts");
  if (name === "typed-sends") return typed.typedSendsOfTab(at);
  if (name === "typed-leaves") return typed.typedLeavesOfTab(at);
  if (name === "typed-loads") return typed.typedLoadsOfTab(at);
  if (name === "typed-besides") return typed.typedBesidesOfTab(at);
  if (name === "typed-unmarked") return typed.typedUnmarkedOfTab(at);
  if (name === "typed-shut") return (await import("./tab-read-only.ts")).readOnlyOfTab(at);
  throw new Error(`tab-host has no run ${name}`);
}

/** The runs that give a page's fields and buttons a file. */
async function fileRun(name: string, at: { page: string; result: string }): Promise<void> {
  if (name === "file-sends") return (await import("./tab-file-sends.ts")).fileSendsOfTab(at);
  if (name === "file-covers") return (await import("./tab-file-covers.ts")).fileCoversOfTab(at);
  const buttons = await import("./tab-file-buttons.ts");
  if (name === "file-buttons") return buttons.fileButtonsOfTab(at);
  if (name === "file-buttons-refused") return buttons.otherButtonsOfTab(at);
  throw new Error(`tab-host has no run ${name}`);
}

/** The runs on forms that hide their choices and draw them. */
async function labelledRun(name: string, at: { page: string; result: string }) {
  if (name === "labelled") return (await import("./tab-labelled.ts")).labelledOfTab(at);
  if (name === "drawn-boxes") return (await import("./tab-drawn-boxes.ts")).drawnBoxesOfTab(at);
  if (name === "labelled-cases")
    return (await import("./tab-labelled-cases.ts")).labelledCasesOfTab(at);
  throw new Error(`tab-host has no run ${name}`);
}

/** The runs that press the buttons of a form's steps, and those of its closed parts. */
async function pressRun(name: "steps" | "closed-parts", at: { page: string; result: string }) {
  if (name === "steps") return (await import("./tab-steps.ts")).stepsOfTab(at);
  return (await import("./tab-closed-parts.ts")).closedPartsOfTab(at);
}

/** The runs of the person's keys in a page that sends a form. */
async function keyRun(name: "send-keys" | "menu-keys", at: { page: string; result: string }) {
  if (name === "send-keys") return (await import("./tab-send-keys.ts")).sendKeysOfTab(at);
  return (await import("./tab-menu-keys.ts")).menuKeysOfTab(at);
}

/** The runs of a form the person submits themselves. */
async function submitsRun(name: "hold-gaps" | "acts-apart", at: { page: string; result: string }) {
  if (name === "hold-gaps") return (await import("./tab-hold-gaps.ts")).gapsOfTab(at);
  return (await import("./tab-acts-apart.ts")).actsApartOfTab(at);
}

/** The runs of what a phone sees of the tab, sends to it and starts beside it. */
async function phoneRun(name: string, made: { readonly page: string; readonly result: string }) {
  if (name === "phone-tries") return (await import("./tab-phone-tries.ts")).phoneTriesOfTab(made);
  if (name === "phone-input") return (await import("./tab-phone-input.ts")).phoneInputOfTab(made);
  if (name === "phone-text") return (await import("./tab-phone-text.ts")).phoneTextOfTab(made);
  if (name === "phone-sends") return (await import("./tab-phone-sends.ts")).phoneSendsOfTab(made);
  if (name === "phone-press") return (await import("./tab-phone-press.ts")).phonePressOfTab(made);
  if (name === "phone-late") return (await import("./tab-phone-late.ts")).phoneLateOfTab(made);
  if (name === "phone-stale") return (await import("./tab-phone-stale.ts")).phoneStaleOfTab(made);
  if (name === "phone-lists") return (await import("./tab-phone-lists.ts")).phoneListsOfTab(made);
  if (name === "phone-boxes") return (await import("./tab-phone-boxes.ts")).phoneBoxesOfTab(made);
  if (name === "phone-width") return (await import("./tab-phone-width.ts")).phoneWidthOfTab(made);
  if (name === "phone-zoom") return (await import("./tab-phone-zoom.ts")).phoneZoomOfTab(made);
  if (name === "phone-gone") return (await import("./tab-phone-gone.ts")).phoneGoneOfTab(made);
  if (name === "phone-seat") return (await import("./tab-phone-seat.ts")).phoneSeatOfTab(made);
  return picturesRun(name, made);
}

/** A whole turn of the agent, or what it forgets once the turn is over. */
async function turnRun(name: string, at: { result: string; local: string[] }) {
  if (name === "turn") return (await import("./tab-turn.ts")).turnOfTab(at);
  return (await import("./tab-forget-read.ts")).forgetReadOfTab(at);
}

if (userData === undefined || page === undefined || result === undefined) {
  fail(new Error("tab-host needs APPLYCALM_USER_DATA, APPLYCALM_TAB_URL and APPLYCALM_RESULT"));
} else {
  // The tab's saved session goes in the test's own folder (AGENTS.md, rule 1).
  app.setPath("userData", userData);
  // LinkedIn's host and the intranet's come from the local form server, an advert's is 0.0.0.0,
  // as a blocker of adverts answers, and no other name resolves, so the host reaches no site on
  // the internet (ENGINEERING §2.3).
  const systems = ["system", "guild", "harbour", "meadow", "chapel", "crater"];
  const own = ["orchard", ...systems].map((name) => `*.${name}.example`);
  const names = [LINKEDIN, INTRANET, ...own].map((name) => `MAP ${name} 127.0.0.1`);
  app.commandLine.appendSwitch(
    "host-resolver-rules",
    `${names.join(", ")}, MAP adverts.example 0.0.0.0, MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`,
  );
  // The agent opens and reads the form server's own sites, and LinkedIn's, which stand in for
  // the public web here. The intranet is no such site.
  const { port } = new URL(page);
  const local = ["127.0.0.1", "localhost", LINKEDIN].map((host) => `http://${host}:${port}`);
  // A top-level await of whenReady() hangs an ES module main file, so it is chained.
  void app
    .whenReady()
    .then(() => readyFor(local))
    .then(async () => {
      if (run === "held") return (await import("./tab-held.ts")).holdTab({ page, result });
      if (run === "scheme") return (await import("./tab-scheme.ts")).schemeOfTab({ page, result });
      if (run === "look") return (await import("./tab-look.ts")).lookOfTab({ page, result });
      if (run === "public") return (await import("./tab-public.ts")).publicOfTab({ page, result });
      if (run === "turn" || run === "forget-read") return turnRun(run, { result, local });
      if (run === "look-all")
        return (await import("./tab-look-all.ts")).lookOfEveryTab({ page, result });
      if (run?.startsWith("ats")) return atsRun(run, { page, result });
      if (run === "own-form")
        return (await import("./tab-own-form.ts")).ownFormOfTab({ page, result });
      if (run === "holds") return (await import("./tab-holds.ts")).holdsOfTab({ page, result });
      if (run === "hold-gaps" || run === "acts-apart") return submitsRun(run, { page, result });
      if (run === "send-keys" || run === "menu-keys") return keyRun(run, { page, result });
      if (run === "steps" || run === "closed-parts") return pressRun(run, { page, result });
      if (run === "more" || run === "more-turns")
        return (await import("./tab-more.ts")).moreOfTab(run, { page, result });
      if (run === "slow-lists")
        return (await import("./tab-slow-lists.ts")).slowListsOfTab({ page, result });
      if (run === "settles")
        return (await import("./tab-settles.ts")).settlesOfTab({ page, result });
      if (run === "find") return (await import("./tab-find.ts")).findOnTab({ page, result });
      if (run === "point") return (await import("./tab-point.ts")).pointOnTab({ page, result });
      if (run === "labelled" || run === "labelled-cases" || run === "drawn-boxes")
        return labelledRun(run, { page, result });
      if (run === "left-frames")
        return (await import("./tab-left-frames.ts")).leftFramesOfTab({ page, result });
      if (run === "profiles" || run === "recorded") return keptRun(run, { page, result });
      if (run?.startsWith("phone-")) return phoneRun(run, { page, result });
      if (run === "covered")
        return (await import("./tab-covered.ts")).coveredOfTab({ page, result });
      if (run?.startsWith("file-")) return fileRun(run, { page, result });
      if (run?.startsWith("typed-")) return typedRun(run, { page, result });
      if (run === "frame-sites")
        return (await import("./tab-frame-sites.ts")).frameSitesOfTab({ page, result });
      if (run === "handles")
        return (await import("./tab-handles.ts")).handlesOfTab({ page, result });
      if (run === "late-frames")
        return (await import("./tab-late-frames.ts")).lateFramesOfTab({ page, result });
      if (run === "acts") return (await import("./tab-acts.ts")).actsOfTab({ page, result });
      if (run === "takes") return (await import("./tab-takes.ts")).takesOfTab({ page, result });
      if (run === "yes-page")
        return (await import("./tab-yes-page.ts")).yesOnPage({ page, result });
      if (run === "yes-frames")
        return (await import("./tab-yes-frames.ts")).yesInFrames({ page, result });
      if (run === "yes") return (await import("./tab-yes.ts")).yesOfTab({ page, result });
      if (run === "picks") return (await import("./tab-picks.ts")).picksOfTab({ page, result });
      if (run === "boxes") return (await import("./tab-boxes.ts")).boxesOfTab({ page, result });
      if (run === "box-owners")
        return (await import("./tab-box-owners.ts")).boxOwnersOfTab({ page, result });
      if (run === "box-words")
        return (await import("./tab-box-words.ts")).boxWordsOfTab({ page, result });
      if (run === "box-oks")
        return (await import("./tab-box-oks.ts")).boxOksOfTab({ page, result });
      if (run === "crashes") return (await import("./tab-crashes.ts")).crashesOfTab({ result });
      return (await import("./tab-run.ts")).readTab({ page, result, linkedIn: LINKEDIN });
    })
    .then(() => app.exit(0), fail);
}
