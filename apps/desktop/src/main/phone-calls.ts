// The one list of what a phone the person allowed may ask of this computer (ARCHITECTURE §8). Each
// call runs what the app's own page runs, with the same schema on its input, but for these:
// `cvPage` and `cvPicture` draw a page of a PDF, `listApplications` says after which row its part
// begins, `startJob` takes a link alone, so the person's own agent for new applications works on it,
// `renamePhone` changes the name that Settings shows for the phone that asks, and for no other,
// `confirmPlace` notes which addresses of this computer the phone that asks keeps, for Settings alone,
// `setNotices` keeps or deletes how notifications reach that phone alone while its app is closed,
// `getProfile` holds no line of a job or an entry, which `profileRow` gives for one of them, and
// each change of a CV or of the profile names what the phone showed of it, or changes nothing.
// `addCvOwnFile` takes the bytes of a file the person picked on the phone, in parts, as a phone can
// name no file of this computer. `addNewCvFile` takes one so for the import that makes a new CV. The
// five others of an import go on with one of a phone's file alone. `readCvImport` has the agent for
// new applications read that file, when it is the one the phone named, and `saveCvImport` names what
// the phone showed of the review. Of an import with the computer's own files a phone hears that it is
// open, and nothing else.
// `setLooking` says whether anyone looks at the phone, or at the other computer that is one here, and
// changes only whether this computer tells another phone whose app is closed.
// `getLook` gives a search for jobs as a phone draws it, and `lookAgain` passes each site with no yes.
//
// Those on a tab need a phone that holds it (phone-live.ts), and Send it sends a form the person
// reads there. `removeCv` and `removeFromProfile` are the two that delete something saved. None of
// them deletes an application or a search, reads or changes a saved answer by itself, searches the
// web, says yes for a site's lists, picks an agent, or changes the providers or any other setting.
// A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { listKin } from "@applycalm/core/forks";
import { ListAsked } from "@applycalm/core/phone-link/applications";
import { ApproveCv } from "@applycalm/core/phone-link/job";
import { OnTab, OnTabOfJob } from "@applycalm/core/phone-link/live-tab";
import type { CallName } from "@applycalm/core/phone-link/messages";
import { Schema } from "effect";
import { parseListedApplications } from "../shared/applications.ts";
import { CHANNELS } from "../shared/bridge.ts";
import { parseSavedPdf } from "../shared/cv-sheet.ts";
import { CvSwitchesSchema } from "../shared/cv-ask.ts";
import { parseCvRows } from "../shared/cvs.ts";
import { FIND_CHANNELS, parseLooks } from "../shared/find-jobs.ts";
import {
  ApplicationIdSchema,
  CvRevision,
  HeldSendSchema,
  parseJobView,
  SiteAnswerSchema,
} from "../shared/job.ts";
import { LINE_CHANNELS } from "../shared/waiting-line.ts";
import { type Asker, Refused } from "./asker.ts";
import { type JobRead, phoneJob, type TabsNow } from "./phone-job.ts";
import { phoneCvList, phoneList } from "./phone-list.ts";
import { phoneLooks } from "./phone-looks.ts";
import type { PhoneSeat } from "./phone-seat.ts";

/** What the phone's view is read from, besides the page's answer. */
interface Seen extends JobRead {
  /** The tab a turn of the application would take. */
  readonly tab: (application: number) => TabsNow;
}

/** What a call on a tab asks of the phone's seat there. */
type Seat = Pick<
  PhoneSeat,
  "takes" | "holds" | "holdsOneOf" | "moves" | "givesBack" | "ownSetup" | "looks"
>;

/** A phone that asks, and its seat at the live tab. */
export interface Caller {
  readonly asker: Asker;
  readonly seat: Seat;
}

/** What the page's own call is given, and for whom it runs. */
interface Given {
  readonly input: unknown;
  readonly asker: Asker;
}

/** A handler that checks a possible send needs the phone to keep the tab until the answer. */
type Release = "now" | "afterAnswer";

interface Listed {
  /** The channel the page makes the same call on, or none for one the seat carries out alone. */
  readonly channel?: string;
  /** What a phone may ask of it, when that is less than the page may. */
  readonly only?: Schema.ConstraintDecoder<unknown>;
  /** What the phone's seat at the tab says of it first, or nothing when that is all of the call. It
   * fails while the phone may not. */
  readonly seated?: (
    input: unknown,
    caller: Caller,
    release: Release,
  ) => Promise<Given> | Given | undefined;
  /** The page's call takes no input. What the phone says is for `told` alone. */
  readonly bare?: true;
  /** What the phone is told, when that is not what the page is told. */
  readonly told?: (
    answer: unknown,
    seen: Seen,
    input: unknown,
  ) => Promise<Schema.Json> | Schema.Json;
}

/** The channels of the calls that only a phone makes. The app's page shows the PDF itself. */
export const CV_PAGE = "phone:cvPage";
export const START_LINK = "phone:startJob";
export const RENAME_PHONE = "phone:rename";
/** It says that the phone that asks has this computer's addresses in its safe. */
export const CONFIRM_PLACE = "phone:confirmPlace";
/** It keeps the way to the phone that asks, through ApplyCalm's own server (phone-notices.ts). */
export const SET_NOTICES = "phone:setNotices";
/** Those on the person's own CVs, which phone-cvs.ts carries out. */
export const PHONE_CVS = {
  open: "phone:cvToEdit",
  picture: "phone:cvPicture",
  save: "phone:saveCv",
  send: "phone:chooseCvSent",
  give: "phone:addCvOwnFile",
  remove: "phone:removeCv",
} satisfies Record<string, string>;

/** Those on a new CV from a file on the phone, which phone-import.ts carries out. */
export const PHONE_IMPORT = {
  give: "phone:addNewCvFile",
  look: "phone:getCvImport",
  read: "phone:readCvImport",
  stop: "phone:stopCvImport",
  drop: "phone:dropCvImport",
  save: "phone:saveCvImport",
} satisfies Record<string, string>;

/** Those on the person's profile, which phone-profile.ts carries out. */
export const PHONE_PROFILE = {
  read: "phone:getProfile",
  row: "phone:profileRow",
  contact: "phone:saveContact",
  preferences: "phone:savePreferences",
  job: "phone:saveJob",
  work: "phone:saveJobWork",
  entry: "phone:saveEntry",
  study: "phone:saveStudy",
  certification: "phone:saveCertification",
  remove: "phone:removeFromProfile",
} satisfies Record<string, string>;

/** Those on the person's searches for jobs, which phone-find.ts carries out. */
export const PHONE_FINDS = {
  look: "phone:getLook",
  again: "phone:lookAgain",
} satisfies Record<string, string>;

/** The phone's Mark as applied. It moves an application nowhere else, so it archives none. */
const MarkApplied = Schema.Struct({
  application: ApplicationIdSchema,
  status: Schema.Literal("applied"),
});

const onCard = SiteAnswerSchema.fields;
/** An answer to a card that waits. A change of one can start a fill in a tab the computer holds. */
const FirstSiteAnswer = Schema.Struct({
  application: onCard.application,
  domain: onCard.domain,
  asked: onCard.asked,
  confirmed: onCard.confirmed,
});

/** The switches a phone moves. It names their changes, as others can wait once its call comes. */
const PhoneSwitches = Schema.Struct({ ...CvSwitchesSchema.fields, revision: CvRevision });

const checks = <T>(schema: Schema.ConstraintDecoder<T>) => Schema.decodeUnknownSync(schema);
const [onTab, onTabOfJob, heldSend] = [checks(OnTab), checks(OnTabOfJob), checks(HeldSendSchema)];
const [listAsked, isLooking] = [checks(ListAsked), checks(Schema.Boolean)];

function needs(allowed: boolean): void {
  if (!allowed) throw new Refused("This phone does not hold the tab.");
}

/** Take control, which the agent, the computer or another phone loses the tab to. */
async function takesTab(input: unknown, { asker, seat }: Caller): Promise<Given> {
  needs(await seat.takes(onTab(input).tab));
  return { input: undefined, asker };
}

/**
 * The phone holds nothing from before the turn that Hand back starts. A page the person opened to
 * look at, or in a tab of their own, is no agent's, so letting go of it is all, and no call goes on.
 */
function handsBack(input: unknown, { asker, seat }: Caller, release: Release): Given | undefined {
  const { tab, application, choice } = onTabOfJob(input);
  const holds = (id: number) => id === tab && seat.holds(tab, Number(application));
  needs(holds(tab));
  const looked = tabOwners.ownerOf(tab) === undefined && tabOwners.sourceOf(tab) !== undefined;
  if (looked || tabOwners.isOwn(tab)) {
    needs(choice === undefined);
    seat.givesBack();
    return undefined;
  }
  if (release === "now") {
    needs(choice === undefined);
    seat.givesBack();
    return { input: application, asker };
  }
  const giving = { tab, connection: seat, release: () => seat.givesBack() };
  return {
    input: choice ? { application, choice } : application,
    asker: { ...asker, holds, giving },
  };
}

/** Send it, for a form of the tab the phone holds, asked again as the form goes. */
function sendsIt(input: unknown, { asker, seat }: Caller): Given {
  const send = heldSend(input);
  const application = Number(send.application);
  needs(seat.holdsOneOf(application));
  return { input: send, asker: { ...asker, holds: (tab) => seat.holds(tab, application) } };
}

/** Back, Forward or Reload in the tab the phone holds. */
const movesTab =
  (how: "back" | "forward" | "reload") =>
  async (input: unknown, { asker, seat }: Caller): Promise<Given> => {
    needs(await seat.moves(onTab(input).tab, how));
    return { input: undefined, asker };
  };

const LISTED: ReadonlyMap<CallName, Listed> = new Map<CallName, Listed>([
  [
    "getJob",
    {
      channel: CHANNELS.getJob,
      told: (answer, { tab, ...read }) => {
        const view = parseJobView(answer);
        return phoneJob(read, view, tab(Number(view.application.id)));
      },
    },
  ],
  [
    "listApplications",
    {
      channel: CHANNELS.listApplications,
      only: ListAsked,
      bare: true,
      told: async (answer, { workspace }, input) =>
        phoneList(parseListedApplications(answer), await workspace(listKin), listAsked(input)),
    },
  ],
  ["startJob", { channel: START_LINK }],
  ["renamePhone", { channel: RENAME_PHONE }],
  ["confirmPlace", { channel: CONFIRM_PLACE }],
  ["setNotices", { channel: SET_NOTICES }],
  [
    "listCvs",
    { channel: CHANNELS.listCvs, bare: true, told: (answer) => phoneCvList(parseCvRows(answer)) },
  ],
  ["cvToEdit", { channel: PHONE_CVS.open }],
  ["cvPicture", { channel: PHONE_CVS.picture }],
  ["saveCv", { channel: PHONE_CVS.save }],
  ["chooseCvSent", { channel: PHONE_CVS.send }],
  ["addCvOwnFile", { channel: PHONE_CVS.give }],
  ["removeCv", { channel: PHONE_CVS.remove }],
  ["addNewCvFile", { channel: PHONE_IMPORT.give }],
  ["getCvImport", { channel: PHONE_IMPORT.look }],
  ["readCvImport", { channel: PHONE_IMPORT.read }],
  ["stopCvImport", { channel: PHONE_IMPORT.stop }],
  ["dropCvImport", { channel: PHONE_IMPORT.drop }],
  ["saveCvImport", { channel: PHONE_IMPORT.save }],
  ["getProfile", { channel: PHONE_PROFILE.read }],
  ["profileRow", { channel: PHONE_PROFILE.row }],
  ["saveContact", { channel: PHONE_PROFILE.contact }],
  ["savePreferences", { channel: PHONE_PROFILE.preferences }],
  ["saveJob", { channel: PHONE_PROFILE.job }],
  ["saveJobWork", { channel: PHONE_PROFILE.work }],
  ["saveEntry", { channel: PHONE_PROFILE.entry }],
  ["saveStudy", { channel: PHONE_PROFILE.study }],
  ["saveCertification", { channel: PHONE_PROFILE.certification }],
  ["removeFromProfile", { channel: PHONE_PROFILE.remove }],
  [
    "listLooks",
    { channel: FIND_CHANNELS.list, bare: true, told: (answer) => phoneLooks(parseLooks(answer)) },
  ],
  ["getLook", { channel: PHONE_FINDS.look }],
  ["lookAgain", { channel: PHONE_FINDS.again }],
  ["stopLook", { channel: FIND_CHANNELS.stop }],
  ["sayNo", { channel: FIND_CHANNELS.sayNo }],
  ["seeLook", { channel: FIND_CHANNELS.seen }],
  ["startChosen", { channel: FIND_CHANNELS.start }],
  ["answerQuestion", { channel: CHANNELS.answerQuestion }],
  ["answerSite", { channel: CHANNELS.answerSite, only: FirstSiteAnswer }],
  ["openAskedSite", { channel: CHANNELS.openAskedSite }],
  ["chooseCv", { channel: CHANNELS.chooseCv }],
  ["skipJob", { channel: CHANNELS.skipJob }],
  ["keepCvSwitches", { channel: CHANNELS.keepCvSwitches, only: PhoneSwitches }],
  ["approveCv", { channel: CHANNELS.approveCv, only: ApproveCv }],
  ["askCvChanges", { channel: CHANNELS.askCvChanges }],
  ["cvPage", { channel: CV_PAGE }],
  [
    "savedCvPdf",
    {
      channel: CHANNELS.savedCvPdf,
      told: async (answer) => Buffer.from(parseSavedPdf(answer)).toString("base64"),
    },
  ],
  ["tryJobAgain", { channel: CHANNELS.tryJobAgain }],
  ["stopJob", { channel: CHANNELS.stopJob }],
  ["moveApplication", { channel: CHANNELS.moveApplication, only: MarkApplied }],
  ["moveInLine", { channel: LINE_CHANNELS.move }],
  ["startWaiting", { channel: LINE_CHANNELS.start }],
  ["goOnWithLine", { channel: LINE_CHANNELS.goOn }],
  ["setLooking", { seated: (input, { seat }) => seat.looks(isLooking(input)) }],
  ["takeControl", { seated: takesTab }],
  ["handBack", { channel: CHANNELS.handBack, seated: handsBack }],
  ["sendHeldForm", { channel: CHANNELS.sendHeldForm, seated: sendsIt }],
  ["goBack", { seated: movesTab("back") }],
  ["goForward", { seated: movesTab("forward") }],
  ["reload", { seated: movesTab("reload") }],
]);

const CHANNELS_LISTED: ReadonlySet<string> = new Set(
  [...LISTED.values()].flatMap(({ channel }) => channel ?? []),
);

/**
 * The names of the calls this computer carries out, which it tells each phone it lets in. A build
 * that was given no address of ApplyCalm's own server has no way to a phone whose app is closed.
 */
export const callsListed = (server: boolean): readonly string[] =>
  [...LISTED.keys()].filter((name) => server || name !== "setNotices");

/** What runs a call of the page, with its input checked first. */
type Served = (input: unknown, asker: Asker) => Promise<unknown>;

export interface PhoneCall {
  readonly name: CallName;
  readonly input?: Schema.Json;
}

const asJson = Schema.decodeUnknownSync(Schema.Json);

export class PhoneCalls {
  readonly #served = new Map<string, { run: Served; release: Release }>();
  #tab: (application: number) => Omit<TabsNow, "locked"> = () => ({
    user: undefined,
    formHeld: false,
    persons: () => false,
    tabOf: () => undefined,
  });

  /** Keeps what tells whose the tab of an application is now. */
  serveTab(tab: (application: number) => Omit<TabsNow, "locked">): void {
    this.#tab = tab;
  }

  /** Keeps what runs the page's calls on `channel`, when a phone may make them too. */
  serve(channel: string, run: Served, release: Release = "now"): void {
    if (CHANNELS_LISTED.has(channel)) this.#served.set(channel, { run, release });
  }

  /** Carries out `call` for `caller`, a phone. It fails when the call is not listed or refused. */
  async make(
    { name, input }: PhoneCall,
    caller: Caller,
    read: JobRead,
  ): Promise<Schema.Json | undefined> {
    const listed = LISTED.get(name);
    const channel = listed?.channel;
    const { run, release = "now" } =
      (channel === undefined ? undefined : this.#served.get(channel)) ?? {};
    if (listed === undefined || (channel !== undefined && run === undefined))
      throw new Error(`A phone cannot call ${name}.`);
    const checked = listed.only ? Schema.decodeUnknownSync(listed.only)(input) : input;
    const given = { input: listed.bare ? undefined : checked, asker: caller.asker };
    const seated = listed.seated ? await listed.seated(checked, caller, release) : given;
    if (seated === undefined) return undefined;
    const answer = await run?.(seated.input, seated.asker);
    const locked = caller.seat.ownSetup;
    const tab = (application: number) => ({ ...this.#tab(application), locked });
    if (listed.told !== undefined) return listed.told(answer, { ...read, tab }, checked);
    return answer === undefined ? undefined : asJson(answer);
  }
}

/** The calls of this app's page that a phone may make, which `handle` in ipc.ts gives here. */
export const phoneCalls = new PhoneCalls();
