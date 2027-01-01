import { type FieldWords, isSensitive } from "../../src/guard/sensitive.ts";
export const named = (name: string, more: Partial<FieldWords> = {}): FieldWords => ({
  name,
  ...more,
});

export const agents = (fields: readonly FieldWords[]) =>
  fields.filter((field) => !isSensitive(field)).map((field) => field.name);

export const persons = (fields: readonly FieldWords[]) =>
  fields.filter((field) => isSensitive(field)).map((field) => field.name);
