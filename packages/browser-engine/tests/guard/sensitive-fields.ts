// Fields by their words, for the tests of which the guard keeps for the person.
import { type FieldWords, isSensitive } from "../../src/guard/sensitive.ts";

export const named = (name: string, more: Partial<FieldWords> = {}): FieldWords => ({
  name,
  ...more,
});

/** The names of the fields of `fields` the guard leaves to the agent. */
export const agents = (fields: readonly FieldWords[]) =>
  fields.filter((field) => !isSensitive(field)).map((field) => field.name);

/** The names of the fields of `fields` the guard keeps for the person. */
export const persons = (fields: readonly FieldWords[]) =>
  fields.filter((field) => isSensitive(field)).map((field) => field.name);
