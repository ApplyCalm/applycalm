// What the page a press landed in showed then, before the page heard the press. The app hears a
// press first, but a busy page answers what the app asks of it only after the press ran, when its
// form may be gone. So a reader in the page (press-reader.ts) tells it as the press lands. A frame has no reader.
import { Schema } from "effect";
import type { WebContents } from "electron";
import type { PageSaid } from "./outcome.ts";

export { PRESS_SAID } from "./said-page.ts";

/** What each frame shows, by the frame's id. */
export type Said = ReadonlyMap<number, PageSaid>;

const Shown = Schema.Struct({
  text: Schema.String,
  fields: Schema.Array(Schema.String),
  password: Schema.Boolean,
  file: Schema.Boolean,
  invalid: Schema.Boolean,
  buttons: Schema.Array(Schema.String),
  pressed: Schema.String,
});

export const readSaid = Schema.decodeUnknownOption(Shown);

/** What a frame tells of a press: what it showed then, and how many ms ago the press came. */
export const ToldSchema = Schema.Struct({ ago: Schema.Finite, said: Shown });

/** A press the app heard, and what the frame it landed in showed, once that frame told. */
export interface Press {
  readonly at: number;
  readonly landed: Map<number, PageSaid>;
}

// The app and the page time one press this far apart at most.
const SAME_PRESS_MS = 1000;
// No page is so busy that it hears a press later than this.
const HEARS_WITHIN_MS = 60_000;

/**
 * The press of `presses` that came at `at`, unless none did or a frame told of it already. A press
 * lands in one frame.
 */
export function pressAt(presses: readonly Press[], at: number): Press | undefined {
  const far = (press: Press) => Math.abs(press.at - at);
  const [press] = presses.toSorted((one, other) => far(one) - far(other));
  if (press === undefined || far(press) > SAME_PRESS_MS) return undefined;
  return press.landed.size === 0 ? press : undefined;
}

const heard = new WeakMap<WebContents, readonly Press[]>();

/**
 * The frame `frame` of `page` told of a press that landed in it. It tells of nothing unless the app
 * heard that press there itself.
 */
export function pressTold(page: WebContents, frame: number, told: typeof ToldSchema.Type): void {
  const press = pressAt(heard.get(page) ?? [], Date.now() - told.ago);
  press?.landed.set(frame, told.said);
}

/**
 * Notes a press the app heard in `page` just now, whoever made it, so what a frame tells of one is
 * never taken for another. Gives what the frame it lands in tells of it, once it has.
 */
export function pressLands(page: WebContents): Said {
  const at = Date.now();
  const press: Press = { at, landed: new Map() };
  const before = (heard.get(page) ?? []).filter((one) => at - one.at < HEARS_WITHIN_MS);
  heard.set(page, [...before, press]);
  return press.landed;
}
