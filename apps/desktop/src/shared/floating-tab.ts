// The small view of the agent's tab that floats over the app's other pages (T3_FEATURES §7), as
// messages between the page and the main process. It is a picture: no message carries an input.
import { Schema } from "effect";
import { ApplicationIdSchema } from "./job.ts";

const Pixels = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1));

const FloatingPictureSchema = Schema.Struct({
  application: ApplicationIdSchema,
  /** Names this picture, so the next one leaves once the page drew it. */
  number: Schema.Int,
  width: Pixels,
  height: Pixels,
  /** The picture as an address the page draws. */
  address: Schema.String.check(Schema.isStartingWith("data:image/jpeg;base64,")),
});
export type FloatingPicture = typeof FloatingPictureSchema.Type;
/** Null once the agent's tab is gone, so no view of it stays. */
export const parseFloatingPicture = Schema.decodeUnknownSync(Schema.NullOr(FloatingPictureSchema));

/** The application whose tab the page wants to see small, or null for none. */
export const FloatingAskSchema = Schema.NullOr(ApplicationIdSchema);

export const FLOATING_CHANNELS = {
  watch: "floating:watch",
  seen: "floating:seen",
  picture: "floating:picture",
} as const;

/** The page's calls for the small view, beside the others of the bridge. */
export interface FloatingBridge {
  readonly watchFloating: (application: string | null) => Promise<void>;
  /** The page drew the picture `number`, so the next may come. */
  readonly floatingSeen: (number: number) => Promise<void>;
  readonly onFloatingPicture: (hear: (picture: FloatingPicture | null) => void) => () => void;
}
