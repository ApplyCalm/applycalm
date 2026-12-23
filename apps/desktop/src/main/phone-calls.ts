// The one list of what a phone the person allowed may ask of this computer (ARCHITECTURE §8). Each
// call runs what the app's own page runs, with the same schema on its input. None of them submits
// an application, sends a form a page held back, presses in the tab, deletes anything or changes
// the profile, the providers or the settings.
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { CallName } from "@applycalm/core/phone-link/messages";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { parseSavedPdf } from "../shared/cv-sheet.ts";
import { ApplicationIdSchema, parseJobView } from "../shared/job.ts";
import type { Asker } from "./asker.ts";
import { phoneJob } from "./phone-job.ts";
import type { Workspace } from "./workspace.ts";

interface Listed {
  /** The channel the page makes the same call on. */
  readonly channel: string;
  /** What a phone may ask of it, when that is less than the page may. */
  readonly only?: Schema.ConstraintDecoder<unknown>;
  /** Whether the phone's own view of the application offers the call now. */
  readonly offered?: (seen: PhoneJob) => boolean;
  /** What the phone is told, when that is not what the page is told. */
  readonly told?: (answer: unknown, workspace: Workspace) => Promise<Schema.Json>;
}

/** The phone's Mark as applied. It moves an application nowhere else, so it archives none. */
const MarkApplied = Schema.Struct({
  application: ApplicationIdSchema,
  status: Schema.Literal("applied"),
});

const LISTED: ReadonlyMap<CallName, Listed> = new Map<CallName, Listed>([
  [
    "getJob",
    {
      channel: CHANNELS.getJob,
      told: (answer, workspace) => phoneJob(workspace, parseJobView(answer)),
    },
  ],
  ["answerQuestion", { channel: CHANNELS.answerQuestion }],
  ["answerSite", { channel: CHANNELS.answerSite }],
  ["chooseCv", { channel: CHANNELS.chooseCv }],
  ["skipJob", { channel: CHANNELS.skipJob }],
  ["keepCvSwitches", { channel: CHANNELS.keepCvSwitches }],
  ["approveCv", { channel: CHANNELS.approveCv }],
  ["askCvChanges", { channel: CHANNELS.askCvChanges }],
  [
    "savedCvPdf",
    {
      channel: CHANNELS.savedCvPdf,
      told: async (answer) => Buffer.from(parseSavedPdf(answer)).toString("base64"),
    },
  ],
  // It could take the tab from the person, as only their Hand back may.
  ["tryJobAgain", { channel: CHANNELS.tryJobAgain, offered: ({ retry }) => retry !== null }],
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

const OfApplication = Schema.Struct({ application: ApplicationIdSchema });

const asJson = Schema.decodeUnknownSync(Schema.Json);

export class PhoneCalls {
  readonly #served = new Map<string, Served>();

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
    if (listed?.offered && !listed.offered(await this.#seen(given, asker, workspace)))
      throw new Error(`A phone cannot call ${name} now.`);
    const answer = await run(given, asker);
    if (listed?.told !== undefined) return listed.told(answer, workspace);
    return answer === undefined ? undefined : asJson(answer);
  }

  /** The application that `input` names, as the phone sees it now. */
  async #seen(input: unknown, asker: Asker, workspace: Workspace): Promise<PhoneJob> {
    const { application } = Schema.decodeUnknownSync(OfApplication)(input);
    const read = await this.#served.get(CHANNELS.getJob)?.(application, asker);
    return phoneJob(workspace, parseJobView(read));
  }
}

/** The calls of this app's page that a phone may make, which `handle` in ipc.ts gives here. */
export const phoneCalls = new PhoneCalls();
