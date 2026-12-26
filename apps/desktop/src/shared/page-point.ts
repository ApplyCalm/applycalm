// Pointing at a field of the browser's page, between the app's page and the main process.
import { PointedField } from "@applycalm/core/message-fields";
import { Schema } from "effect";
import { ApplicationIdSchema } from "./job.ts";

/**
 * One pointing of the person's, from the press that asks for it to its end: whose form, and which
 * one since the app's page opened. All that is heard of it says so, as word of an old one can come
 * after the person left it for another application's.
 */
const NAMED = {
  application: ApplicationIdSchema,
  session: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
};
export const PointingNameSchema = Schema.Struct(NAMED);
export type PointingName = typeof PointingNameSchema.Type;

/** The person starts to point at an application's form, outlined in the colour of the app's links. */
export const PageAskToPointSchema = Schema.Struct({
  ...NAMED,
  colour: Schema.String.check(Schema.isPattern(/^#[0-9a-f]{6}$/i)),
});
export type PageAskToPoint = typeof PageAskToPointSchema.Type;

type Parts = readonly [number, number, number];

/** How light a colour is, from 0 to 1, as WCAG counts it. */
function lightOf(parts: Parts): number {
  const [r = 0, g = 0, b = 0] = parts.map((part) =>
    part <= 10 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Between these a colour shows at 3 to 1 or more on a white page and on a black one.
const DARKEST = 0.11;
const LIGHTEST = 0.29;

/** The outline's colour: the `colour`, as `#rrggbb`, in a shade that shows on a site of any ground. */
export function coloursOf(colour: string) {
  const part = (at: number) => Number.parseInt(colour.slice(at, at + 2), 16);
  let shade: Parts = [part(1), part(3), part(5)];
  const toward = (end: number) => {
    const [r, g, b] = shade;
    const step = (from: number) => Math.round(from + (end - from) / 16);
    shade = [step(r), step(g), step(b)];
  };
  while (lightOf(shade) > LIGHTEST) toward(0);
  while (lightOf(shade) < DARKEST) toward(255);
  const [r, g, b] = shade;
  return { r, g, b };
}

/** To the next field of the page, or the one before. */
export const PointStepSchema = Schema.Literals([1, -1]);
export type PointStep = typeof PointStepSchema.Type;

/**
 * What the app's page hears of it: the field pointed at now, or none, one the person picked, and
 * the end when they did not ask the app's page for it. They pressed Escape in the page, the page or
 * its application went, or it could not be read.
 */
export const PagePointEventSchema = Schema.Union([
  Schema.Struct({
    ...NAMED,
    kind: Schema.Literal("over"),
    field: Schema.optionalKey(PointedField),
  }),
  Schema.Struct({ ...NAMED, kind: Schema.Literal("picked"), field: PointedField }),
  Schema.Struct({
    ...NAMED,
    kind: Schema.Literal("ended"),
    why: Schema.Literals(["person", "moved", "unread"]),
  }),
]);
export type PagePointEvent = typeof PagePointEventSchema.Type;

/** Their part of the bridge's channels (bridge.ts). */
export const POINT_CHANNELS = {
  pointAtPage: "browser:point",
  stopPointing: "browser:stop-pointing",
  stepPoint: "browser:step-point",
  pickPoint: "browser:pick-point",
  pagePoint: "browser:point-event",
} as const;

/** The bridge's calls to point at a field of the page. */
export interface PointCalls {
  /**
   * Starts to point at the fields of the page on show, which hears nothing of the person's mouse
   * until it ends. Gives false when that page is not the form of the application asked for.
   */
  readonly pointAtPage: (ask: PageAskToPoint) => Promise<boolean>;
  /** Ends that pointing, begun or not. One that began since goes on. */
  readonly stopPointing: (which: PointingName) => Promise<void>;
  /** Points at the next field of the page, or the one before. */
  readonly stepPoint: (by: PointStep) => Promise<void>;
  /** Picks the field pointed at, as a press on it does. */
  readonly pickPoint: () => Promise<void>;
  /** Calls `listener` with what becomes of the pointing, and returns the way to stop. */
  readonly onPagePoint: (listener: (event: PagePointEvent) => void) => () => void;
}

/** Throws when the value is nothing the app's page hears of it. */
export const parsePagePointEvent = Schema.decodeUnknownSync(PagePointEventSchema);
