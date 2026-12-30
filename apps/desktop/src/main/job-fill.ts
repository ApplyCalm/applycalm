// The fill turn after Approve CV (PRD, Journey B steps 6 and 8): the agent fills the form on the
// site the person confirmed, the employer's or a job board's, in the tab it drives until the
// person takes it or the agent hands it over (ARCHITECTURE §4.3), and stops before Submit. The run
// keeps each field ApplyCalm saw the agent fill and each file it attached (Questions 14).
import type { Act } from "@applycalm/browser-engine/guard/act";
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import { pictureOf } from "@applycalm/browser-engine/look";
import { markStarted } from "@applycalm/browser-engine/page-started";
import { withoutOutline } from "@applycalm/browser-engine/outline";
import { PersonsTab } from "@applycalm/browser-engine/owner";
import type { FillOwner } from "./fill-control.ts";
import { toAttach } from "@applycalm/core/approved-files";
import { keepAttached, keepFilled } from "@applycalm/core/fill";
import { recordedJob } from "@applycalm/core/fit";
import { askFrame } from "@applycalm/core/frame-ask";
import { type FormPictureKey, keepFormPicture } from "@applycalm/core/form-pictures";
import { saidNone } from "@applycalm/core/portal";
import { toldAnswers } from "@applycalm/core/questions";
import { confirmedSite, runsOf } from "@applycalm/core/runs";
import type { ActResult } from "@applycalm/browser-engine/act";
import type { BrowserRun } from "@applycalm/harness-bridge/tools/browser";
import { fillTurn } from "@applycalm/harness-bridge/tools/job-task";
import { startFillTools } from "@applycalm/harness-bridge/tools/server";
import type { WebContents } from "electron";
import { normalize, sep } from "node:path";
import { Effect } from "effect";
import { folderOf } from "./cv-saved.ts";
import { fileWriters } from "./file-writers.ts";
import { type Place, placeOf } from "./filled-place.ts";
import { browserCalls } from "./job-calls.ts";
import type { TabRun } from "./job-browser.ts";
import type { NextTurns } from "./job-next.ts";
import { type FieldReads, pointedOn, whileAgents } from "./job-pointed.ts";
import { readyAfterSite } from "./job-told.ts";
import type { TurnScope, TurnTools } from "./job-run.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { afterLook } from "./turn-looks.ts";
import { wordCopyIn } from "./word-copy.ts";

/**
 * What the fill turn of `application` reads before it starts: the job, the form's address, the
 * approved CV and the person's answers on its question cards. What the person wrote to the agent,
 * it reads once at work.
 */
const fillData = (folder: string, application: number) =>
  Effect.gen(function* () {
    const job = yield* recordedJob(folder, application);
    const events = (yield* runsOf(application)).flatMap((run) => run.events);
    const approved = events.findLast((event) => event.kind === "tailorApproved");
    if (approved?.kind !== "tailorApproved")
      return yield* Effect.die(new Error(`Application ${application} has no CV to send.`));
    const answers = yield* toldAnswers(application);
    const { form } = yield* fillSite(application);
    const asked = events.findLast((event) => event.kind === "site" && !event.framed);
    // A form is filled on a portal's card only once the person said that the site is none.
    const onBoard =
      asked?.kind === "site" && asked.board === true && (!asked.portal || asked.onBoard);
    const board = onBoard ? { board: true as const } : {};
    const none = saidNone(events, new URL(form).hostname) ? { notPortal: true as const } : {};
    const at = yield* folderOf(folder, application);
    const files = toAttach(approved.file, yield* Effect.promise(() => wordCopyIn(at)));
    return { job, form, ...board, ...none, ...files, answers };
  });

/** The fill turn's site, in one read: the cards the person confirmed, and the form it starts on. */
const fillSite = (application: number) =>
  Effect.gen(function* () {
    const { form, sites } = yield* confirmedSite(application);
    if (form === undefined)
      return yield* Effect.die(new Error(`Application ${application} has no form to fill.`));
    return { sites, form };
  });

/** What an act the agent made filled, as the run keeps it, if it filled anything. */
function keptOf(run: number, action: Act, place: Place) {
  if (action.kind === "type") return keepFilled(run, { ...place, value: action.text });
  if (action.kind === "select") return keepFilled(run, { ...place, value: action.option });
  if (action.kind === "check" && action.checked)
    return keepFilled(run, { ...place, value: place.field });
  // Kept as the browser read the file, so ./resume.pdf is the resume.pdf the person approved.
  // Windows writes a folder's name with a backslash, and the approval holds a slash.
  if (action.kind === "upload") {
    const file = normalize(action.path).split(sep).join("/");
    return keepAttached(run, { field: place.field, file });
  }
  return undefined;
}

const PERSONS_TAB = { refused: "persons_tab" } as const;

/** The person's tab refuses an act, which the agent hears; any other failure rises. */
function personsTab(cause: unknown): typeof PERSONS_TAB {
  if (cause instanceof PersonsTab) return PERSONS_TAB;
  throw cause;
}

/** The person's tab's refusal once `owner` says the tab is theirs, else nothing. */
function personsNow(owner: FillOwner): typeof PERSONS_TAB | undefined {
  try {
    owner.agentMay();
    return undefined;
  } catch (cause) {
    return personsTab(cause);
  }
}

const FRAME_ASKED = { handoff: "site_not_confirmed", frameAsked: true } as const;

/** Asks the person about the frame at `address`. Tells whether a card of the application then waits. */
const frameAsked = (run: number, address: string) =>
  askFrame(run, address).pipe(
    Effect.as(true),
    Effect.catchTags({
      SiteAskOpen: () => Effect.succeed(true),
      FrameNotAsked: () => Effect.succeed(false),
    }),
  );

/** The application a fill turn fills in, and its run. */
interface FillIds {
  readonly application: number;
  readonly run: number;
}

/** The fill, how it asks before each step, and whether its agent looked at another application. */
interface FillReach extends FillIds, Pick<TurnTools, "looked" | "page"> {
  readonly asksFor: TurnTools["steps"];
}

/**
 * The tab's tools of fill run `run`, as the agent drives the tab for `owner`. Reads, acts and
 * moves stop once the tab is the person's, as after the agent's handoff, so the agent reads nothing
 * the person types there (owner, after Claude's review of #115). Each act that filled a field is
 * kept, under the name and the place the agent's latest read gave the field.
 */
function filling(
  next: NextTurns,
  { application, run, asksFor, looked, page }: FillReach,
  base: TabRun,
  owner: FillOwner,
): BrowserRun {
  let tree = "";
  // An agent may call two tools at once. Each waits for the one before to end, so a step after a
  // refused button finds the tab the person's (council on #115).
  const { inTurn } = oneAtATime();
  const steps = asksFor({
    act: (action, before) => owner.agentActs(() => base.act(action, before)).catch(personsTab),
    after: acted,
    inTurn,
  });
  return {
    handsOver: true,
    snapshot: () =>
      steps.read(async () => {
        const refused = personsNow(owner);
        if (refused !== undefined) return refused;
        const read = await base.snapshot();
        // Send it can give the person the tab while the page is read, so the agent reads nothing
        // of the page they drive from then on, such as the employer's reply (Next 335).
        const late = personsNow(owner);
        if (late !== undefined) return late;
        if ("read" in read) tree = read.read.tree;
        return read;
      }),
    navigate: async (target) =>
      afterLook(looked, target) ??
      steps.move(async () => {
        const refused = personsNow(owner);
        if (refused !== undefined) return refused;
        // The move asks again as it loads, and the tab may be the person's by then. Send it can
        // give them the tab during the load, so the agent hears nothing of the page (Next 335).
        const moved = await base.navigate(target).catch(personsTab);
        return personsNow(owner) ?? moved;
      }),
    act: async (action) => afterLook(looked, action) ?? steps.act(action),
  };

  async function acted(action: Act, result: ActResult): Promise<ActResult> {
    // Only the engine tells of a frame's address, so the agent can have no site asked about.
    if ("frame" in result && (await next.workspace(frameAsked(run, result.frame)))) {
      next.changed(application);
      return FRAME_ASKED;
    }
    // A button the guard refused is the person's to press, so the tab is theirs at once, as the
    // owner chose on 2026-12-04, with no wait on the agent's handoff (ARCHITECTURE §4.4).
    if ("handoff" in result && result.handoff === "button_needs_human") {
      await owner.refused("pagePosted" in result ? "post" : "button");
      next.changed(application);
    }
    const place = "ref" in action ? placeOf(tree, action.ref) : { field: "" };
    // An act whose page then tried to send its form went in all the same, so it is kept, unless
    // the page does not show the answer.
    const went = "acted" in result || ("pagePosted" in result && result.kept !== false);
    // Closing the page asks the person first from here on.
    if (went) markStarted(page());
    const kept = went ? keptOf(run, action, place) : undefined;
    if (kept !== undefined) {
      await next.workspace(kept);
      next.changed(application);
    }
    return result;
  }
}

/**
 * Keeps a picture of the form the agent of `key.run` just handed over as ready to submit, for the
 * ready card (PRD, Journey B step 8). The picture is taken first, so it shows the form as it was
 * handed over. A page that went away or left the person's confirmed site keeps no picture.
 */
async function keepReadyPicture(next: NextTurns, key: FormPictureKey, page: WebContents) {
  if (page.isDestroyed()) return;
  const address = page.getURL();
  const picture = await withoutOutline(page, () => pictureOf(page));
  if (picture === undefined || page.isDestroyed() || page.getURL() !== address) return;
  const { application, run, handoff } = key;
  const { sites } = await next.workspace(confirmedSite(application));
  if (!onConfirmedSite(address, sites)) return;
  const events = (await next.workspace(runsOf(application))).find((one) => one.id === run)?.events;
  const handed = events?.filter((one) => one.kind === "handoff")[handoff];
  if (handed?.kind !== "handoff" || handed.reason !== "ready_to_submit") return;
  await fileWriters.write(application, () =>
    keepFormPicture(next.folder, key, Buffer.from(picture, "base64")),
  );
  next.changed(application);
}

/** What a turn whose tools have not started knows of the page. */
const noFields: FieldReads["fields"] = () => Promise.resolve([]);
const notYetPersons = () => false;

/** The fill turn of `application`, whose job link is `link`. */
export async function fillingTurn(
  next: NextTurns,
  application: number,
  link: string,
): Promise<TurnScope> {
  const data = await next.workspace(fillData(next.folder, application));
  // Read once at work, so a message kept while the turn waited to start is in it.
  let fields = noFields;
  let persons = notYetPersons;
  const told = async (stops: AbortSignal) => {
    const { told: read, now } = await readyAfterSite(next, application, stops);
    const { pointed, ...rest } = read;
    const found = pointed && pointedOn(pointed, await whileAgents(fields, persons, stops));
    const mentioned = await next.workspace(now);
    return { ...rest, ...(found ? { pointed: found } : {}), ...mentioned };
  };
  return {
    application,
    link,
    turn: async (stops) => fillTurn({ ...data, ...(await told(stops)) }),
    // The sites are read afresh for each move, the form is the one the turn was given: a form whose
    // host the person takes back is refused as taken back, not swapped for an older card's (§4.4).
    form: data.form,
    fillSite: async () => ({ ...(await next.workspace(fillSite(application))), form: data.form }),
    tools: async ({
      run,
      cwd,
      browser,
      drive,
      page,
      steps,
      fields: shown,
      threads,
      looked,
      plans,
    }) => {
      const owner = drive();
      fields = shown;
      persons = () => personsNow(owner) !== undefined;
      const scope = { folder: next.folder, application, run, cwd, threads, plans };
      // A run's tools start once, so its handoffs are counted here in the order they were kept.
      let handoffs = 0;
      // The person drives from the handoff on, though the agent's turn may still be ending.
      const handedOver = () => {
        const handoff = handoffs;
        handoffs += 1;
        owner.toPerson();
        next.changed(application);
        void keepReadyPicture(next, { application, run, handoff }, page());
      };
      // A question's card shows at once, as the agent ends its turn.
      const asked = () => next.changed(application);
      const reach = { application, run, asksFor: steps, looked, page };
      const browsing = browserCalls(next, scope, filling(next, reach, await browser(), owner));
      return startFillTools(scope, browsing, { handedOver, asked }, next.playbooks);
    },
  };
}
