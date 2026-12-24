// A phone with one application open, against the real connection. The test plays the computer.
import type { CvApproved, PhoneJob } from "@applycalm/core/phone-link/job";
import type { FromPhone } from "@applycalm/core/phone-link/messages";
import { JobDesk } from "../../src/jobs/desk.ts";
import type { JobShown, OpenJob } from "../../src/jobs/open-job.ts";
import type { Press } from "../../src/jobs/press.ts";
import { type Here, here, paired } from "../link/phone-here.ts";
import { type Guest, until } from "../link/test-computer.ts";

const APPLICATION = "7";
const QUESTION = {
  number: 3,
  question: "Why do you want to work with books?",
  draft: "I ran a reading group for four years.",
  saveable: true,
};
export const JOB: PhoneJob = {
  application: APPLICATION,
  company: "Harbour Lane Books",
  role: "Shop manager",
  waits: "question",
  busy: false,
  turn: null,
  retry: null,
  questions: [QUESTION],
  site: null,
  fit: null,
  cvChanges: null,
  ended: null,
  cvSaved: false,
};
/** The agent goes on, and nothing waits. */
export const ANSWERED: PhoneJob = { ...JOB, waits: null, questions: [], busy: true, turn: 4 };
export const ANSWER = {
  name: "answerQuestion",
  input: { application: APPLICATION, number: 3, save: true, text: "I love them." },
} as const;

/** Comments on the CV's changes, sent with the second one off. */
export const COMMENTS = {
  name: "askCvChanges",
  input: {
    application: "7",
    revision: "a",
    comments: [{ index: 0, text: "Shorter." }],
    dropped: [1],
  },
} as const satisfies Press;
/** The CV's changes that wait, which hold no line. */
export const CHANGES = { revision: "a", language: "en", sections: [], off: [] };

type Call = Extract<FromPhone, { readonly type: "call" }>;

export interface Opened {
  readonly at: Here;
  readonly guest: Guest;
  readonly job: OpenJob;
  /** Waits until the screen shows something `fits` takes. */
  readonly shown: (fits: (shown: JobShown) => boolean) => Promise<JobShown>;
}

export const callsOf = ({ heard }: Guest, name: Call["name"]): Call[] =>
  heard.flatMap((message) => (message.type === "call" && message.name === name ? [message] : []));

/** The call `name` that a connection hears as its `count`th. */
export const callTo = (guest: Guest, name: Call["name"], count = 1): Promise<Call> =>
  until(() => callsOf(guest, name)[count - 1]);

export const give = (guest: Guest, { id }: Call, value?: PhoneJob | CvApproved | false) =>
  guest.end.send({ type: "answer", id, done: true, ...(value === undefined ? {} : { value }) });

export const refuse = (guest: Guest, { id }: Call) =>
  guest.end.send({ type: "answer", id, done: false });

export const opened = (body: (open: Opened) => Promise<void>): Promise<void> =>
  here(async (at) => {
    const guest = await paired(at);
    const job = new JobDesk(at.link).job(APPLICATION);
    const close = job.listen(() => undefined);
    await give(guest, await callTo(guest, "getJob"), JOB);
    const shown = (fits: (shown: JobShown) => boolean) =>
      until(() => (fits(job.shown()) ? job.shown() : undefined));
    await shown((one) => !one.old);
    try {
      await body({ at, guest, job, shown });
    } finally {
      close();
    }
  });
