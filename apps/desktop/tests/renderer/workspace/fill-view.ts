// What the live fill's tests share: Kestrel Maps' application as the main process shows it, its
// runs, and the events of a fill turn (Questions 14 and 15).
import type { FeedEvent, JobRun, JobView } from "../../../src/shared/job.ts";

// Made-up data only (AGENTS.md, rule 8).
export const WORDS = { newApplication: "New application", language: "en" } as const;
export const at = (second: number) => `2026-12-03T11:19:${String(second).padStart(2, "0")}.000Z`;
export const NOW = new Date(at(50));

const kestrel: JobView["application"] = {
  id: "7",
  company: "Kestrel Maps",
  role: "Frontend Engineer, Maps",
  location: "Lisbon",
  sourceUrl: "https://kestrelmaps.example/careers/frontend-maps",
  route: "site",
  status: "inProgress",
  changedAt: at(0),
  postingClosedAt: null,
};

/** Messages as the person wrote them, with no picture. */
export type Wrote = readonly Pick<JobView["messages"][number], "text" | "sentAt">[];

interface Shape {
  readonly wrote?: Wrote;
  readonly working?: boolean;
  readonly goingOn?: boolean;
  readonly drives?: boolean;
  readonly personsTab?: boolean;
  readonly fillDue?: boolean;
  readonly turnDue?: boolean;
  readonly formGone?: true | undefined;
  readonly formOpen?: true;
  readonly siteTaken?: true;
  readonly needs?: JobView["needs"];
  readonly askedNothing?: true;
  readonly waitsInLine?: true;
  readonly leftOver?: boolean;
  readonly status?: JobView["application"]["status"];
  readonly appliedAt?: string;
  readonly heldOpen?: readonly string[];
  readonly heldWaiting?: readonly string[];
  readonly formPictures?: JobView["formPictures"];
  readonly answerFiles?: NonNullable<JobView["answerFiles"]>;
  readonly helpers?: JobView["helpers"];
}

export const view = (runs: readonly JobRun[], shape: Shape = {}): JobView => ({
  application: { ...kestrel, status: shape.status ?? "inProgress" },
  appliedAt: shape.appliedAt ?? null,
  runs,
  helpers: shape.helpers ?? [],
  working: shape.working ?? false,
  goingOn: shape.goingOn ?? false,
  fit: null,
  language: "en",
  cvs: [],
  tailored: null,
  drives: shape.drives ?? false,
  personsTab: shape.personsTab ?? false,
  fillDue: shape.fillDue ?? true,
  turnDue: shape.turnDue ?? true,
  ...(shape.askedNothing === undefined ? {} : { askedNothing: shape.askedNothing }),
  ...(shape.formGone === undefined ? {} : { formGone: shape.formGone }),
  ...(shape.formOpen === undefined ? {} : { formOpen: shape.formOpen }),
  ...(shape.siteTaken === undefined ? {} : { siteTaken: shape.siteTaken }),
  ...(shape.needs === undefined ? {} : { needs: shape.needs }),
  ...(shape.waitsInLine === undefined ? {} : { waitsInLine: shape.waitsInLine }),
  leftOver: shape.leftOver ?? false,
  messages: (shape.wrote ?? []).map((message) => ({ ...message, pictures: [] })),
  takesPictures: false,
  formPictures: shape.formPictures ?? [],
  ...(shape.answerFiles === undefined ? {} : { answerFiles: shape.answerFiles }),
  heldOpen: shape.heldOpen ?? [],
  heldWaiting: shape.heldWaiting ?? [],
  agent: { account: null, model: null, effort: null, serviceTier: null },
});
export const run = (
  events: readonly FeedEvent[],
  state: JobRun["state"] = "ended",
  id = 1,
): JobRun => ({
  id,
  state,
  startedAt: at(0),
  endedAt: state === "working" ? null : at(40),
  events,
});
type From = Extract<FeedEvent, { kind: "filled" }>["from"];
export const filled = (field: string, second: number, from: From = "profile") =>
  ({ kind: "filled", field, from, at: at(second) }) as const;
export const attached: FeedEvent = {
  kind: "attached",
  field: "Resume/CV",
  file: "resume.pdf",
  at: at(9),
};
/** The person's Approve CV, which saved the tailored CV as the file the fill attaches. */
export const approval: FeedEvent = {
  kind: "tailorApproved",
  kept: [],
  file: "resume.pdf",
  at: at(1),
};
