// The card of a form handed over as ready to submit, as the feed draws it (DESIGN.md, Activity feed).
import type { NamedCvFile } from "./cv-model.ts";

export interface ReadyItem {
  readonly kind: "ready";
  readonly at: Date;
  readonly filled: number;
  readonly fromProfile: number;
  readonly fromSaved: number;
  readonly answered: number;
  /** The CV attached to the form, when it takes one. */
  readonly file?: NamedCvFile;
  /** Where the app kept its picture of the form as it was handed over: the run and its handoff. */
  readonly picture?: { readonly run: number; readonly handoff: number };
  /** The form waits on this card, so its Review the form is the main action. */
  readonly waits?: true;
  /** Its form was sent, or may have been, so the card only keeps what was filled. */
  readonly sent?: "yes" | "maybe";
  /**
   * Its page is gone with all that was filled. `fills`: a press has the agent fill it again, and
   * `opened`: also on the page that is open again. `filling`: it does, and `queued`: it will.
   * `opens`: only its page opens again, and `stays`: a card about the site comes first.
   * `siteTaken`: the person took back their yes to the site, so they give it again first.
   * `maySent`: the person may have sent it. `over`: a later form took its place, or they said
   * that the site is not the one.
   */
  readonly gone?:
    | "fills"
    | "opened"
    | "filling"
    | "queued"
    | "opens"
    | "stays"
    | "siteTaken"
    | "maySent"
    | "over";
}
