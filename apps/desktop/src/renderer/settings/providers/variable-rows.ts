// The rows a provider's variables are edited in, as T3 Code's `providerEnvironmentVariables`. A row
// can stand for less than a variable while the person types, so what is saved is worked out of them.
import { isSameName, isVariableName } from "@applycalm/harness-bridge/typed";
import type { SavedVariable, ToolChange } from "../../../shared/tool-setup.ts";
import { onWindows } from "../../shortcuts.ts";

export interface VariableRow {
  readonly id: string;
  readonly name: string;
  readonly value: string;
  readonly sensitive: boolean;
  /** The name the sensitive value is saved under. The page never gets a saved value back. */
  readonly savedAs?: string;
  /** What the settings hold for the row, which stands until the row itself can be saved. */
  readonly was?: SavedVariable;
}

type Typed = NonNullable<ToolChange["variables"]>;
/** A name that is none, that another row has too, or that another row's variable is still saved under. */
export type RowIssue = "name" | "twice" | "taken";

/** What decides whether a value can be kept, and when two names are one. */
export interface Place {
  readonly encrypts: boolean;
  readonly platform: NodeJS.Platform;
}

let made = 0;
const newId = () => `variable-${(made += 1)}`;

/** A new row keeps its value apart, as T3 Code's does, until the person says it may be read. */
export const newRow = (): VariableRow => ({
  id: newId(),
  name: "",
  value: "",
  sensitive: true,
});

const rowOf = (was: SavedVariable, id: string): VariableRow => {
  const { name, sensitive, value = "" } = was;
  return { id, name, value, sensitive, ...(sensitive ? { savedAs: name } : {}), was };
};

/** The rows of the saved variables. */
export const rowsOf = (saved: readonly SavedVariable[]): readonly VariableRow[] =>
  saved.map((was) => rowOf(was, newId()));

const isTouched = ({ name, sensitive, value }: VariableRow, was: SavedVariable) =>
  name !== was.name || sensitive !== was.sensitive || value !== (was.value ?? "");

/**
 * `rows` once the settings hold `saved`. A row with something typed that is not saved stays as it
 * is, whatever else was saved, and each other one follows the settings with its place and focus.
 */
export function following(
  rows: readonly VariableRow[],
  saved: readonly SavedVariable[],
): readonly VariableRow[] {
  const stayed = rows.flatMap((row): readonly VariableRow[] => {
    const { was, savedAs, ...typed } = row;
    if (was === undefined) return [row];
    const now = saved.find(({ name }) => name === was.name);
    if (!isTouched(row, was)) return now === undefined ? [] : [rowOf(now, row.id)];
    if (now === undefined) return [typed];
    return [{ ...typed, ...(savedAs !== undefined && now.sensitive ? { savedAs } : {}), was: now }];
  });
  const has = (name: string) => rows.some(({ was }) => was?.name === name);
  return [...stayed, ...rowsOf(saved.filter(({ name }) => !has(name)))];
}

const isBlank = ({ name, value, sensitive, was }: VariableRow) =>
  name === "" && value === "" && sensitive && was === undefined;

const isSaved = ({ name, savedAs }: VariableRow) => savedAs !== undefined && savedAs === name;

/** Whether the page has no value to save under another name or as plain text. */
export const isShut = (row: VariableRow): boolean => isSaved(row) && row.value === "";

/** Whether Remove would take away a locked value, which nobody can read back first. */
export const hasSavedSecret = ({ was }: VariableRow): boolean => was?.sensitive === true;

/**
 * Whether a row names a sensitive variable whose value is still to come. So does one unlocked with
 * nothing typed, as an empty value would take the place of the locked one.
 */
export const waitsForValue = (row: VariableRow): boolean =>
  row.name !== "" && row.value === "" && (row.sensitive || hasSavedSecret(row)) && !isSaved(row);

/** Whether a row holds a locked value that has yet to be encrypted and saved. */
export const isNewSecret = (row: VariableRow): boolean =>
  row.sensitive && row.value !== "" && !isSaved(row);

/** One row's variable as it goes to be saved. */
interface Sent {
  readonly row: string;
  readonly variable: Typed[number];
}

const variableOf = (row: VariableRow): Typed[number] => {
  const { name, value, sensitive } = row;
  return sensitive && isSaved(row) ? { name, sensitive } : { name, sensitive, value };
};

/**
 * What each row saves, and what is wrong with its name. What is saved under a name leaves the
 * settings only as the person removes its row, or as that row itself is saved under another name.
 * So a row that can't be saved keeps what was saved for it, and no other row takes that name, which
 * can hold back the next row in turn.
 */
function judged(rows: readonly VariableRow[], given: Partial<Place>) {
  const { encrypts = true, platform = onWindows() ? "win32" : "linux" } = given;
  const issues = new Map<string, RowIssue>();
  for (const row of rows) {
    if (isBlank(row)) continue;
    const named = rows.filter(({ name }) => isSameName(name, row.name, platform));
    const owner = named.find(({ was }) => was && isSameName(was.name, row.name, platform));
    if (!isVariableName(row.name)) issues.set(row.id, "name");
    else if ((owner ?? named[0]) !== row) issues.set(row.id, "twice");
  }
  const waits = (row: VariableRow) =>
    isBlank(row) || waitsForValue(row) || (!encrypts && isNewSecret(row));
  const held = new Set(rows.filter((row) => issues.has(row.id) || waits(row)));
  const isTaken = ({ name }: VariableRow) =>
    [...held].some(({ was }) => was && isSameName(was.name, name, platform));
  const nextTaken = () => rows.find((row) => !held.has(row) && isTaken(row));
  for (let row = nextTaken(); row !== undefined; row = nextTaken()) {
    issues.set(row.id, "taken");
    held.add(row);
  }
  const sent = rows.flatMap((row): readonly Sent[] => {
    const variable = held.has(row) ? row.was : variableOf(row);
    return variable === undefined ? [] : [{ row: row.id, variable }];
  });
  return { issues, sent };
}

/** What is wrong with the names of `rows`, by the row's id, which keeps each from being saved. */
export const issuesOf = (
  rows: readonly VariableRow[],
  place: Partial<Place> = {},
): ReadonlyMap<string, RowIssue> => judged(rows, place).issues;

/** What the rows save, each with the row it is of. */
export const toSave = (rows: readonly VariableRow[], place: Partial<Place> = {}): readonly Sent[] =>
  judged(rows, place).sent;

/** The variables `rows` save. */
export const savedBy = (rows: readonly VariableRow[], place: Partial<Place> = {}): Typed =>
  toSave(rows, place).map(({ variable }) => variable);

/**
 * Another value takes the saved one's place, and so does the same one once it is plain text. With
 * nothing typed, the locked value that is saved stands again.
 */
export function changed(
  row: VariableRow,
  patch: Partial<Pick<VariableRow, "name" | "value" | "sensitive">>,
): VariableRow {
  const { savedAs, ...rest } = { ...row, ...patch };
  const { name, value, sensitive, was } = rest;
  if (value === "" && sensitive && was?.sensitive === true && was.name === name)
    return { ...rest, savedAs: name };
  const renamed = patch.value === undefined && patch.sensitive === undefined;
  return renamed && savedAs !== undefined ? { ...rest, savedAs } : rest;
}

/**
 * `rows` once `sent` is saved. The page lets go of each locked value that was, but the one of the
 * row the person is still `inside`, who may type a value to rename or unlock its variable.
 */
export function kept(
  rows: readonly VariableRow[],
  sent: readonly Sent[],
  inside?: string,
): readonly VariableRow[] {
  return rows.map(({ was: _before, ...row }) => {
    const now = sent.find((one) => one.row === row.id)?.variable;
    if (now === undefined) return row;
    const { name, sensitive, value } = now;
    const same = row.sensitive && sensitive && name === row.name && (value ?? "") === row.value;
    return {
      ...row,
      ...(same ? { savedAs: name, value: row.id === inside ? row.value : "" } : {}),
      was: sensitive ? { name, sensitive } : { name, sensitive, value: value ?? "" },
    };
  });
}

/** `rows` once the person left the one with `id`, whose locked value goes if it is saved. */
export const leftRow = (rows: readonly VariableRow[], id: string): readonly VariableRow[] =>
  rows.map((row) => (row.id === id && isSaved(row) ? { ...row, value: "" } : row));

/** A row the person removed, whose variable may still be saved, and the place it had. */
export interface Removed {
  readonly row: VariableRow;
  readonly place: number;
}

/** The row with `id` as it goes. */
export const removed = (rows: readonly VariableRow[], id: string): readonly Removed[] =>
  rows.flatMap((row, place) => (row.id === id ? [{ row, place }] : []));

/** The removed rows a variable is still saved for, once `sent` is saved. */
export const stillSaved = (gone: readonly Removed[], sent: readonly Sent[]): readonly Removed[] =>
  gone.flatMap(({ row, place }) =>
    kept([row], sent).flatMap((now) => (now.was === undefined ? [] : [{ row: now, place }])),
  );

/**
 * `rows` with the removed ones back in their places, the one that went last first. Each comes back
 * as it is saved, so what was typed in it and never saved stays gone, as does a locked value.
 */
export const putBack = (
  rows: readonly VariableRow[],
  gone: readonly Removed[],
): readonly VariableRow[] =>
  gone.reduceRight(
    (now, { row: { id, was }, place }) =>
      was === undefined || now.some((row) => row.id === id)
        ? now
        : now.toSpliced(place, 0, rowOf(was, id)),
    rows,
  );

const shown = (variables: readonly { name: string; sensitive: boolean; value?: string }[]) =>
  JSON.stringify(
    variables.map(({ name, sensitive, value }) => [name, sensitive, sensitive ? null : value]),
  );

export const sameVariables = (one: readonly SavedVariable[], other: readonly SavedVariable[]) =>
  shown(one) === shown(other);

/** Whether `rows` save nothing new. `shown` hides a secret, so one typed anew is looked for first. */
export function holds(
  rows: readonly VariableRow[],
  saved: readonly SavedVariable[],
  place: Partial<Place> = {},
): boolean {
  const next = savedBy(rows, place);
  return (
    !next.some(({ sensitive, value }) => sensitive && value !== undefined) &&
    shown(next) === shown(saved)
  );
}
