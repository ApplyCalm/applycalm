// The parts that more than one message of the phone's connection is made of.
import { Schema } from "effect";

export const Between = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));
export const Id = Between(1, 2 ** 31 - 1);

/** An application, as the desktop's own calls name it (`ApplicationIdSchema`). */
export const Application = Schema.String.check(Schema.isPattern(/^\d{1,9}$/));
