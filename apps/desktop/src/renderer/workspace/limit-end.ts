// The end of a run whose AI account reached its usage limit: who ran it and, on the latest one,
// when the limit resets and whether the application can go on by itself then.
import type { FeedEvent, JobView } from "../../shared/job.ts";
import { sameLimit } from "../../shared/limits.ts";
import type { ProviderId } from "../../shared/providers.ts";

export interface LimitEnd {
  /** The provider that ran it. */
  readonly ran: ProviderId;
  /** What the end offers, while no later run came. */
  readonly now?: {
    /** When the limit resets, or undefined when the tool did not say. */
    readonly resetsAt?: Date;
    /** When the application goes on by itself, which the person said yes to. */
    readonly waitsFor?: Date;
    /** The application still uses that account, so going on by itself is of use. */
    readonly canWait?: true;
  };
}

type Used = Extract<FeedEvent, { kind: "agentUsed" }>;

const providerOf = ({ pi, openCode, cli }: Partial<Used>): ProviderId =>
  pi ? "pi" : openCode ? "opencode" : (cli ?? "codex");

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
  if (!latest || view.working) return { ran };
  return {
    ran,
    now: {
      ...(resetsAt === undefined ? {} : { resetsAt: new Date(resetsAt) }),
      ...(view.limitWait === undefined ? {} : { waitsFor: new Date(view.limitWait) }),
      ...(used !== undefined && sameLimit(used, view.agent) ? { canWait: true } : {}),
    },
  };
}
