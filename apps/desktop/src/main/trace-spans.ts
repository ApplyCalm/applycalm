// What a trace may hold, and its bytes as OpenTelemetry's JSON. Names come from fixed lists or from
// channels in the code, and values are times, counts or words of fixed lists. So no word of a
// person, a page or an error's message fits in. A new fact needs the same care, and PRIVACY.md.
import type { CallCame, CallDid } from "@applycalm/core/run-calls";
import type { PostingAnswer } from "@applycalm/core/postings";
import type { RefusedReason } from "../shared/import.ts";
import type { HarnessId } from "./run-agent.ts";

/** A request of the page, by its channel. */
export type PageStep = `page.${string}`;
export type TurnStep = "agent.turn" | "agent.search";
type ToolStep = `tool.${CallDid}`;
export type StepName = TurnStep | ToolStep | PageStep | "posting.check";

const CODES = [
  "EACCES",
  "EBUSY",
  "ECONNREFUSED",
  "ECONNRESET",
  "EEXIST",
  "EMFILE",
  "ENOENT",
  "ENOSPC",
  "ENOTFOUND",
  "EPERM",
  "EPIPE",
  "ETIMEDOUT",
  "ERR_SQLITE_ERROR",
] as const;
const CLASSES = ["TypeError", "RangeError", "SyntaxError", "ReferenceError"] as const;
export type ErrorKind = RefusedReason | (typeof CODES)[number] | (typeof CLASSES)[number] | "other";

/** What went wrong, as one of a fixed list. An error's own words can hold anything, so none goes. */
export function errorKindOf(error: unknown): ErrorKind {
  if (!(error instanceof Error)) return "other";
  const code = "code" in error ? error.code : undefined;
  return (
    CODES.find((known) => known === code) ??
    CLASSES.find((known) => known === error.constructor.name) ??
    "other"
  );
}

/** What a step can tell beside its name and its times. */
export interface Facts {
  readonly provider?: HarnessId;
  readonly by?: "app" | "phone" | "person" | "itself";
  readonly outcome?: CallCame | PostingAnswer | "completed" | "stopped" | "unanswered";
  readonly error?: ErrorKind;
  readonly calls?: number;
}

/** A moment in a step, for what has no start of its own. */
export interface Note {
  readonly name: ToolStep;
  readonly atMs: number;
  readonly facts: Facts;
}

export interface Step {
  readonly trace: string;
  readonly id: string;
  /** The step it is a part of. */
  readonly parent?: string;
  readonly name: StepName;
  /** In milliseconds since 1970, with a part of one. */
  readonly startMs: number;
  readonly endMs: number;
  readonly facts: Facts;
  readonly failed: boolean;
  readonly notes?: readonly Note[];
  readonly notesLeftOut?: number;
}

/** What is told of the app with every request. */
export interface About {
  readonly version: string;
  readonly system: NodeJS.Platform;
}

// The channels are written in the code. The form keeps out an id or an address all the same.
const CHANNEL = /^[a-z]+(?:-[a-z]+)*:[a-z]+(?:-[a-z]+)*$/iu;

export const pageStep = (channel: string): PageStep =>
  `page.${CHANNEL.test(channel) ? channel : "other"}`;

const text = (key: string, stringValue: string) => ({ key, value: { stringValue } });

const attributesOf = ({ provider, by, outcome, error, calls }: Facts) => [
  ...(provider === undefined ? [] : [text("applycalm.provider", provider)]),
  ...(by === undefined ? [] : [text("applycalm.by", by)]),
  ...(outcome === undefined ? [] : [text("applycalm.outcome", outcome)]),
  ...(error === undefined ? [] : [text("error.type", error)]),
  ...(calls === undefined ? [] : [{ key: "applycalm.calls", value: { intValue: String(calls) } }]),
];

/** Nanoseconds as text, since the protocol's whole numbers are longer than JSON's. */
const nanos = (ms: number): string => String(BigInt(Math.round(ms * 1000)) * 1000n);

const spanOf = (step: Step) => ({
  traceId: step.trace,
  spanId: step.id,
  ...(step.parent === undefined ? {} : { parentSpanId: step.parent }),
  name: step.name,
  // The protocol's number for a step inside a program.
  kind: 1,
  startTimeUnixNano: nanos(step.startMs),
  endTimeUnixNano: nanos(step.endMs),
  attributes: attributesOf(step.facts),
  ...(step.notes === undefined
    ? {}
    : {
        events: step.notes.map(({ name, atMs, facts }) => ({
          timeUnixNano: nanos(atMs),
          name,
          attributes: attributesOf(facts),
        })),
      }),
  ...(step.notesLeftOut ? { droppedEventsCount: step.notesLeftOut } : {}),
  status: { code: step.failed ? 2 : 1 },
});

/** The body of one request with `steps`. */
export const exportOf = ({ version, system }: About, steps: readonly Step[]): string =>
  JSON.stringify({
    resourceSpans: [
      {
        resource: {
          attributes: [
            text("service.name", "applycalm"),
            text("service.version", version),
            text("os.type", system === "win32" ? "windows" : system),
          ],
        },
        scopeSpans: [{ scope: { name: "applycalm" }, spans: steps.map(spanOf) }],
      },
    ],
  });
