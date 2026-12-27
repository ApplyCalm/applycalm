// How far a page moves so that the keyboard covers no part the person needs while they type.
import { SPACE } from "../theme/tokens.ts";

export interface Span {
  readonly top: number;
  readonly bottom: number;
}

/** What to scroll by so that `part` ends clear of the `room` over the keyboard, its top in view. */
export const liftOver = (part: Span, room: Span): number =>
  Math.max(0, Math.min(part.bottom + SPACE.m - room.bottom, part.top - room.top));

/**
 * Which part of a page is typed in now. The page moves for it when its field gets the focus, when
 * the part gets another height, and when the room over the keyboard changes.
 */
export function typedPart<Part>() {
  let typed: Part | undefined;
  let lift: ((part: Part) => void) | undefined;
  let bring: ((part: Part) => void) | undefined;
  return {
    /** How the page moves until a part stands over the keyboard. */
    movesBy: (moves: (part: Part) => void): void => {
      lift = moves;
    },
    /** How the page moves until a part starts at its top. */
    bringsBy: (moves: (part: Part) => void): void => {
      bring = moves;
    },
    /** Moves the page to `part`, which has something to say. */
    brings: (part: Part): void => bring?.(part),
    typesIn: (part: Part): void => {
      typed = part;
      lift?.(part);
    },
    /** The field of `part` lost the focus or is gone. Another part may have it by then. */
    left: (part: Part): void => {
      if (typed === part) typed = undefined;
    },
    changed: (part: Part): void => {
      if (typed === part) lift?.(part);
    },
    roomChanged: (): void => {
      if (typed !== undefined) lift?.(typed);
    },
  };
}
