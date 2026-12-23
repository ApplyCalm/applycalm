// The `type` and `autocomplete` attributes by which a form says, in any language, that a field takes
// a password, a one-time code, a birthday or a card (ARCHITECTURE §4.4).

const AUTOCOMPLETE = new Set(["current-password", "new-password", "bday", "one-time-code"]);
const AUTOCOMPLETE_STARTS = ["bday-", "cc-"];

/** Whether `autocomplete`, a list of tokens, names one of these. */
const namesOne = (autocomplete: string): boolean =>
  autocomplete
    .toLowerCase()
    .split(/\s+/)
    .some(
      (token) =>
        AUTOCOMPLETE.has(token) || AUTOCOMPLETE_STARTS.some((start) => token.startsWith(start)),
    );

/** Whether a field's own attributes say that it takes one of these. */
export const asksByKind = (field: { type?: string; autocomplete?: string }): boolean =>
  field.type?.toLowerCase() === "password" || namesOne(field.autocomplete ?? "");
