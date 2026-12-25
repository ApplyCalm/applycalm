// The name and the colour a person gives one of a provider's setups, to tell it from the others.
import { Schema } from "effect";

export const SetupNameSchema = Schema.String.check(
  Schema.isMaxLength(60),
  Schema.isPattern(/^[^\0\r\n]*$/),
  Schema.isPattern(/\S/),
);

/** The colours that tell setups apart, by name. The style sheet holds their values. */
export const ACCOUNT_COLOURS = ["blue", "teal", "green", "amber", "red", "pink", "purple"] as const;
export const AccountColourSchema = Schema.Literals(ACCOUNT_COLOURS);
export type AccountColour = typeof AccountColourSchema.Type;
const isAccountColour = Schema.is(AccountColourSchema);

export const colourField = {
  // Any word, so a colour a newer build saved never makes the settings unreadable here.
  colour: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[a-z]{1,20}$/))),
};
/** What the person chose for the look of a Codex account's page and mark. */
export const accountLook = {
  ...colourField,
  /** The person asked to see the account's email and plan, which are never saved themselves. */
  showDetails: Schema.optionalKey(Schema.Literal(true)),
};
export const OwnCodexSchema = Schema.Struct(accountLook);
export type AccountLook = typeof OwnCodexSchema.Type;

/** The colour `look` names, or undefined for none and for one this build does not have. */
export const colourOf = (look: Pick<AccountLook, "colour"> | undefined) =>
  isAccountColour(look?.colour) ? look.colour : undefined;
