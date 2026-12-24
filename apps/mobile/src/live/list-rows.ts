// The rows of a list the page opened, with its headings, for what the person typed to find one.
import { plain } from "../language-choices.ts";
import type { List } from "./page-shown.ts";

export type ListRow =
  | { readonly heading: string }
  /** An option by its place in the whole list, which is what the computer knows it by. */
  | {
      readonly at: number;
      readonly label: string;
      readonly disabled: boolean;
      readonly chosen: boolean;
    };

/** The options that hold `typed`, or stand under a heading that does, each group under its own. */
export function rowsOf({ options, chosen }: List, typed: string): readonly ListRow[] {
  const sought = plain(typed);
  const rows: ListRow[] = [];
  let under: string | undefined;
  for (const [at, { label, disabled, group }] of options.entries()) {
    if (!plain(label).includes(sought) && !plain(group ?? "").includes(sought)) continue;
    if (group !== undefined && group !== under) rows.push({ heading: group });
    under = group;
    rows.push({ at, label, disabled, chosen: at === chosen });
  }
  return rows;
}
