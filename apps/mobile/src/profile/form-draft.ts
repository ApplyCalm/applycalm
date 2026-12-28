// What the person changes on a form of My profile and has not saved. It keeps what they read, so a
// save names that, and a change made on the computer meanwhile is shown before it is replaced.
import type { Fields, FormBase } from "./forms.ts";

export interface FormDraft {
  /** What the computer had as the person read it. */
  readonly base: FormBase;
  readonly fields: Fields;
  /** What the computer has of each field that the person and someone there both changed. */
  readonly theirs: Partial<Fields>;
  /** The computer turned a press away, as it has another version, and the person's own words still
   * differ from that. */
  readonly clashed: boolean;
}

export const draftOf = (base: FormBase): FormDraft => ({
  base,
  fields: base.fields,
  theirs: {},
  clashed: false,
});

export const typing = (draft: FormDraft, change: Fields): FormDraft => ({
  ...draft,
  fields: { ...draft.fields, ...change },
});

export const isChanged = ({ base, fields }: Pick<FormDraft, "base" | "fields">): boolean =>
  Object.entries(fields).some(([name, text]) => text !== (base.fields[name] ?? ""));

/** The draft over what is there `now`, so that the next save names what the person then sees. What they
 * did not change is the computer's. */
export function onto({ base, fields, theirs }: FormDraft, now: FormBase): FormDraft {
  const next: Record<string, string> = { ...now.fields };
  const both: Record<string, string> = {};
  for (const [name, typed] of Object.entries(fields)) {
    const [before, there] = [base.fields[name] ?? "", now.fields[name] ?? ""];
    if (typed === before) continue;
    next[name] = typed;
    if (there !== typed && (there !== before || theirs[name] !== undefined)) both[name] = there;
  }
  return { base: now, fields: next, theirs: both, clashed: isChanged({ base: now, fields: next }) };
}
