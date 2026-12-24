// The one list of what a phone the person allowed may ask of this computer (ARCHITECTURE §8). Each
// call but `cvPage` runs what the app's own page runs, with the same schema on its input. None of
// them submits an application, sends a form a page held back, presses in the tab, deletes one or
// changes the profile, the providers or the settings.
import { ApproveCv } from "@applycalm/core/phone-link/job";
import type { CallName } from "@applycalm/core/phone-link/messages";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { parseSavedPdf } from "../shared/cv-sheet.ts";
import { CvSwitchesSchema } from "../shared/cv-ask.ts";
import { ApplicationIdSchema, CvRevision, parseJobView } from "../shared/job.ts";
import type { Asker } from "./asker.ts";
import { phoneJob } from "./phone-job.ts";
import type { TabNow } from "./phone-retry.ts";
import type { Workspace } from "./workspace.ts";

/** What the phone's view is read from, besides the page's answer. */
interface Seen {
  readonly workspace: Workspace;
  /** The tab a turn of the application would take. */
  readonly tab: (application: number) => TabNow;
}

interface Listed {
  /** The channel the page makes the same call on. */
  readonly channel: string;
  /** What a phone may ask of it, when that is less than the page may. */
  readonly only?: Schema.ConstraintDecoder<unknown>;
  /** What the phone is told, when that is not what the page is told. */
  readonly told?: (answer: unknown, seen: Seen) => Promise<Schema.Json>;
}

/** The channel of the one call that only a phone makes. The app's page shows the PDF itself. */
export const CV_PAGE = "phone:cvPage";

/** The phone's Mark as applied. It moves an application nowhere else, so it archives none. */
const MarkApplied = Schema.Struct({
  application: ApplicationIdSchema,
  status: Schema.Literal("applied"),
});

/** The switches a phone moves. It names their changes, as others can wait once its call comes. */
const PhoneSwitches = Schema.Struct({ ...CvSwitchesSchema.fields, revision: CvRevision });

const LISTED: ReadonlyMap<CallName, Listed> = new Map<CallName, Listed>([
  [
    "getJob",
    {
      channel: CHANNELS.getJob,
      told: (answer, { workspace, tab }) => {
        const view = parseJobView(answer);
        return phoneJob(workspace, view, tab(Number(view.application.id)));
      },
    },
  ],
  ["answerQuestion", { channel: CHANNELS.answerQuestion }],
  ["answerSite", { channel: CHANNELS.answerSite }],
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
]);

const CHANNELS_LISTED: ReadonlySet<string> = new Set(
  [...LISTED.values()].map(({ channel }) => channel),
);

/** What runs a call of the page, with its input checked first. */
type Served = (input: unknown, asker: Asker) => Promise<unknown>;

export interface PhoneCall {
  readonly name: CallName;
  readonly input?: Schema.Json;
}

const asJson = Schema.decodeUnknownSync(Schema.Json);

export class PhoneCalls {
  readonly #served = new Map<string, Served>();
  #tab: Seen["tab"] = () => ({ user: undefined, formHeld: false, persons: () => false });

  /** Keeps what tells whose the tab of an application is now. */
  serveTab(tab: Seen["tab"]): void {
    this.#tab = tab;
  }

  /** Keeps what runs the page's calls on `channel`, when a phone may make them too. */
  serve(channel: string, run: Served): void {
    if (CHANNELS_LISTED.has(channel)) this.#served.set(channel, run);
  }

  /** Carries out `call` for `asker`, a phone. It fails when the call is not listed or refused. */
  async make(
    { name, input }: PhoneCall,
    asker: Asker,
    workspace: Workspace,
  ): Promise<Schema.Json | undefined> {
    const listed = LISTED.get(name);
    const run = listed && this.#served.get(listed.channel);
    if (run === undefined) throw new Error(`A phone cannot call ${name}.`);
    const given = listed?.only ? Schema.decodeUnknownSync(listed.only)(input) : input;
    const answer = await run(given, asker);
    if (listed?.told !== undefined) return listed.told(answer, { workspace, tab: this.#tab });
    return answer === undefined ? undefined : asJson(answer);
  }
}

/** The calls of this app's page that a phone may make, which `handle` in ipc.ts gives here. */
export const phoneCalls = new PhoneCalls();
