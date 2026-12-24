// How far a page moves so that the keyboard covers no part the person needs while they type.
import { SPACE } from "../theme/tokens.ts";

export interface Span {
  readonly top: number;
  readonly bottom: number;
}

/** What to scroll by so that `part` ends clear of the `room` over the keyboard, its top in view. */
export const liftOver = (part: Span, room: Span): number =>
  Math.max(0, Math.min(part.bottom + SPACE.m - room.bottom, part.top - room.top));
