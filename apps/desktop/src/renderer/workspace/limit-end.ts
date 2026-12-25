// The end of a run whose AI account reached its usage limit: who ran it and, on the latest one,
// when the limit resets and whether the application can go on by itself then.
import type { JobView, NamedAgent } from "../../shared/job.ts";
import { type ProviderId, providerOf } from "../../shared/providers.ts";

export interface LimitNow {
  /** The run that ended, which a yes to go on is for. */
  readonly run: number;
  /** When the limit resets, or undefined when the tool did not say. */
  readonly resetsAt?: Date;
  /** When the application goes on by itself, which the person said yes to. */
  readonly waitsFor?: Date;
  /** It can go on by itself, with the agent and the account that reached the limit. */
  readonly canWait?: true;
  /** The person's yes to go on ended by itself, so nothing goes on without them. */
  readonly lapsed?: true;
  /** The fallback agent of Settings, which can go on in its place. */
  readonly fallback?: NamedAgent;
  /** That agent looks for the job on the web first, as the application has no link yet. */
  readonly searches?: true;
}

export interface LimitEnd {
  /** The provider that ran it. */
  readonly ran: ProviderId;
  /** What the end offers, while no later run came. */
  readonly now?: LimitNow;
}

/** What the end at `resetsAt` says of run `run`, and of what comes next where it is the `latest`. */
export function limitEndOf(
  view: JobView,
  run: number,
  { resetsAt, latest }: { readonly resetsAt: string | undefined; readonly latest: boolean },
): LimitEnd {
  const used = view.runs
    .find(({ id }) => id === run)
    ?.events.find((event) => event.kind === "agentUsed");
  const ran = providerOf(used ?? {});
  // One in the line has its ways on over the message box (WaitingNotice.tsx).
  if (!latest || view.working || view.waitsInLine) return { ran };
  const lapsed = view.limitLapsed === true;
  const fallback = view.limitFallback;
  return {
    ran,
    now: {
      run,
      ...(resetsAt === undefined ? {} : { resetsAt: new Date(resetsAt) }),
      ...(view.limitWait === undefined ? {} : { waitsFor: new Date(view.limitWait) }),
      ...(view.limitGoesOn && !lapsed ? { canWait: true } : {}),
      ...(lapsed ? { lapsed: true } : {}),
      ...(fallback === undefined ? {} : { fallback }),
      ...(fallback && view.application.sourceUrl === null ? { searches: true } : {}),
    },
  };
}

/**
 * Where the end stands at a time: the tool told no reset, the reset is ahead, the application waits
 * to go on, it goes on in a moment, or the limit has reset.
 */
export type LimitStep = "untimed" | "ahead" | "waits" | "soon" | "reset";

export function limitStepOf({ resetsAt, waitsFor }: LimitNow, at: Date): LimitStep {
  if (waitsFor !== undefined) return waitsFor > at ? "waits" : "soon";
  if (resetsAt === undefined) return "untimed";
  return resetsAt > at ? "ahead" : "reset";
}
