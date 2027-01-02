// What happened last on an application, for the short history under a phone's cards. It names steps
// and what they were about, and none of the person's answers or the CV's lines.
import type { PastStep, PhoneJob } from "@applycalm/core/phone-link/job";
import type { RunEvent } from "@applycalm/core/run-events";
import type { FeedEvent, JobView } from "../shared/job.ts";

type Past = NonNullable<PhoneJob["history"]>[number] & { readonly what: PastStep };
/** What happened, and what it was about. */
type Step = Pick<Past, "about"> & { readonly what: PastStep };
type Event = FeedEvent | RunEvent;
type Seen = { readonly runs: readonly { readonly events: readonly Event[] }[] } & Pick<
  JobView,
  "cvs"
>;
type Of<K extends FeedEvent["kind"]> = Extract<FeedEvent, { kind: K }>;

/** The most a phone shows. The whole feed is on the computer. */
const MOST = 8;

/** What is named by its kind alone. */
const PLAIN: ReadonlyMap<FeedEvent["kind"], PastStep> = new Map([
  ["tailor", "wroteCv"],
  ["tailorAsked", "askedCvChanges"],
  ["tailorApproved", "savedCv"],
  ["filled", "filled"],
  ["attached", "attachedCv"],
  ["handoff", "ready"],
]);

const siteAnswer = (confirmed: boolean, site: Of<"site"> | undefined): Step => {
  const about = site === undefined ? {} : { about: site.domain };
  if (site?.portal && confirmed) return { what: "notPortal", ...about };
  if (site?.board) return { what: confirmed ? "boardConfirmed" : "boardRefused", ...about };
  if (site?.framed) return { what: confirmed ? "framedConfirmed" : "framedRefused", ...about };
  return { what: confirmed ? "siteConfirmed" : "siteRefused", ...about };
};

class History {
  readonly #view: Seen;
  readonly #past: Past[] = [];
  #site: Of<"site"> | undefined;
  readonly #questions = new Map<number, string>();

  constructor(view: Seen) {
    this.#view = view;
    for (const event of view.runs.flatMap(({ events }) => events)) this.#add(event);
  }

  /** The steps, with that the person marked the application as applied at `marked`, in its place. */
  last(marked: string | undefined): Past[] {
    if (marked === undefined) return this.#past.slice(-MOST);
    const later = this.#past.findIndex(({ at }) => at > marked);
    const place = later === -1 ? this.#past.length : later;
    return this.#past.toSpliced(place, 0, { what: "markedApplied", at: marked }).slice(-MOST);
  }

  #add(event: Event): void {
    if (event.kind === "site") this.#site = event;
    if (event.kind === "question") this.#questions.set(event.number, event.question);
    const past = this.#of(event);
    if (past === undefined) return;
    // A form is filled field by field, and a page can be opened again, which is one thing to a
    // person who looks back. An answer names what it was about, so each one stays.
    if (past.about === undefined && past.what === this.#past.at(-1)?.what) return;
    this.#past.push({ ...past, at: event.at });
  }

  #of(event: Event): Step | undefined {
    if (event.kind === "step") return { what: event.step };
    if (event.kind === "siteAnswer") return siteAnswer(event.confirmed, this.#site);
    if (event.kind === "cvChoice") return { what: "choseCv", ...this.#cv(event.cv) };
    if (event.kind === "answer")
      return { what: "blank" in event ? "leftBlank" : "answered", ...this.#question(event.number) };
    if (event.kind === "applied") return { what: "arrived", about: event.site };
    if (event.kind === "handoff" && event.reason !== "ready_to_submit") return undefined;
    const what = PLAIN.get(event.kind);
    return what === undefined ? undefined : { what };
  }

  #cv(id: number): { readonly about?: string } {
    const cv = this.#view.cvs.find((one) => one.id === String(id));
    return cv === undefined ? {} : { about: cv.name };
  }

  #question(number: number): { readonly about?: string } {
    const question = this.#questions.get(number);
    return question === undefined ? {} : { about: question };
  }
}

/**
 * The last steps of `view`, which last moved to Applied at `appliedAt` (`lastMovedToApplied`). A page
 * that said it arrived moves it at the time of its own event, and the person at any other.
 */
export function phoneHistory(view: Seen, appliedAt: string | null = null): Past[] {
  const byItself = view.runs.some(({ events }) =>
    events.some(({ kind, at }) => kind === "applied" && at === appliedAt),
  );
  return new History(view).last(byItself ? undefined : (appliedAt ?? undefined));
}
