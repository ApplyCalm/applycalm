import { Data } from "effect";

/**
 * Why a connection between a phone and the computer ended: the two hold the wrong keys, a message
 * did not open, it was longer than this side takes, or it made no sense once open, one key sealed
 * as much as it may, or one of the two apps is too old for the other.
 */
export type LinkEnding =
  | "handshake"
  | "damaged"
  | "tooLarge"
  | "notUnderstood"
  | "usedUp"
  | "updatePhone"
  | "updateComputer";

/** Holds a reason and nothing else, since the error behind it can quote a message or a key. */
export class LinkRefused extends Data.TaggedError("LinkRefused")<{ readonly why: LinkEnding }> {}
