// The rows a provider's variables are edited in, as T3 Code's `providerEnvironmentVariables`. A row
// can stand for less than a variable while the person types, so what is saved is worked out of them.
import { isVariableName } from "@applycalm/harness-bridge/typed";
import type { SavedVariable, ToolChange } from "../../../shared/tool-setup.ts";

export interface VariableRow {
  readonly id: string;
  readonly name: string;
  readonly value: string;
  readonly sensitive: boolean;
  /** The name the sensitive value is saved under. The page never gets a saved value back. */
  readonly savedAs?: string;
}

type Typed = NonNullable<ToolChange["variables"]>;
export type RowIssue = "name" | "twice";

let made = 0;
const newId = () => `variable-${(made += 1)}`;

/** A new row keeps its value apart, as T3 Code's does, until the person says it may be read. */
export const newRow = (): VariableRow => ({
  id: newId(),
  name: "",
  value: "",
  sensitive: true,
});

/** The rows of the saved variables. One of the same name keeps its row, and the row its focus. */
export function rowsOf(
  saved: readonly SavedVariable[],
  before: readonly VariableRow[] = [],
): readonly VariableRow[] {
  return saved.map(({ name, sensitive, value = "" }) => ({
    id: before.find((row) => row.name === name)?.id ?? newId(),
    name,
    value,
    sensitive,
    ...(sensitive ? { savedAs: name } : {}),
  }));
}

const isBlank = ({ name, value, sensitive }: VariableRow) =>
  name === "" && value === "" && sensitive;

const isSaved = ({ name, savedAs }: VariableRow) => savedAs !== undefined && savedAs === name;

/** Whether the page has no value to save under another name or as plain text. */
export const isShut = (row: VariableRow): boolean => isSaved(row) && row.value === "";

/** What keeps a row, and with it every other one, from being saved. */
export function issueOf(row: VariableRow, rows: readonly VariableRow[]): RowIssue | undefined {
  if (isBlank(row)) return undefined;
  if (!isVariableName(row.name)) return "name";
  const first = rows.find(({ name }) => name === row.name);
  return first === row ? undefined : "twice";
}

/** Whether a row names a sensitive variable whose value is still to come. */
export const waitsForValue = (row: VariableRow): boolean =>
  row.name !== "" && row.sensitive && row.value === "" && !isSaved(row);

/** The variables `rows` save, or undefined while a row holds them back. */
export function savedBy(rows: readonly VariableRow[]): Typed | undefined {
  if (rows.some((row) => issueOf(row, rows) !== undefined)) return undefined;
  return rows
    .filter((row) => !isBlank(row) && !waitsForValue(row))
    .map((row) => {
      const { name, value, sensitive } = row;
      return sensitive && isSaved(row) ? { name, sensitive } : { name, sensitive, value };
    });
}

/** Another value takes the saved one's place, and so does the same one once it is plain text. */
export function changed(
  row: VariableRow,
  patch: Partial<Pick<VariableRow, "name" | "value" | "sensitive">>,
): VariableRow {
  const { savedAs, ...rest } = { ...row, ...patch };
  const renamed = patch.value === undefined && patch.sensitive === undefined;
  return renamed && savedAs !== undefined ? { ...rest, savedAs } : rest;
}

/** `rows` once `sent` is saved, so no sensitive value among them is sent again. */
export function kept(rows: readonly VariableRow[], sent: Typed): readonly VariableRow[] {
  return rows.map((row) =>
    row.sensitive &&
    sent.some(({ name, sensitive, value }) => sensitive && name === row.name && value === row.value)
      ? { ...row, savedAs: row.name }
      : row,
  );
}

const shown = (variables: readonly { name: string; sensitive: boolean; value?: string }[]) =>
  JSON.stringify(
    variables.map(({ name, sensitive, value }) => [name, sensitive, sensitive ? null : value]),
  );

export const sameVariables = (one: readonly SavedVariable[], other: readonly SavedVariable[]) =>
  shown(one) === shown(other);

/** Whether `rows` save nothing but what is saved already. */
export const holds = (rows: readonly VariableRow[], saved: readonly SavedVariable[]): boolean => {
  const next = savedBy(rows);
  if (next === undefined || next.some(({ sensitive, value }) => sensitive && value !== undefined))
    return false;
  return shown(next) === shown(saved);
};
