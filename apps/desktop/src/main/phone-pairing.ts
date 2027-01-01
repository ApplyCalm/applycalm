// How adding a phone stands, as Settings shows it.
import type { PairingCode } from "@applycalm/core/phone-link/messages";

interface Asking {
  readonly state: "asking";
  /** Names this question, so an answer never reaches a phone that asked after it. */
  readonly ask: number;
  readonly name: string;
  readonly digits: string;
}

/** How adding a phone stands: a code on show, a phone that asks, or one that left as it asked. */
export type Pairing =
  | { readonly state: "code"; readonly code: PairingCode; readonly until: number }
  | Asking
  | { readonly state: "gone" };
