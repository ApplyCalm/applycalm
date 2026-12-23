// The fields the person pointed at for their messages, looked up on the form's page as a fill turn
// starts, so its agent is told where each stands, or that the page shows it no more.
import { fieldsOf } from "@applycalm/browser-engine/point-fields";
import { type FieldAt, fieldAgain } from "@applycalm/browser-engine/pointed";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { PointedMessage } from "@applycalm/core/messages";
import type { ToldPointed } from "@applycalm/harness-bridge/tools/job-pointed";

/** What a turn reads for the person's words. */
export interface FieldReads {
  /** The fields the form's page shows now, or none of a page it could not read. */
  readonly fields: () => Promise<readonly FieldAt[]>;
}

/** The fields the tab of `reader` shows now. A page that cannot be read shows none. */
export async function fieldsNow(
  reader: Pick<PageReader, "aside"> | undefined,
): Promise<readonly FieldAt[]> {
  if (reader === undefined) return [];
  try {
    const found = await reader.aside(fieldsOf);
    return "refused" in found ? [] : found.value;
  } catch (cause) {
    if (cause instanceof TypeError || cause instanceof RangeError) throw cause;
    // The page moved on as it was read. The agent hears its fields were not found, and looks.
    return [];
  }
}

/** Each field of `pointed` with its ref among `fields`, or that they do not hold it. */
export const pointedOn = (
  pointed: readonly PointedMessage[],
  fields: readonly FieldAt[],
): ToldPointed[] =>
  pointed.map(({ words, fields: meant }) => ({
    words,
    fields: meant.map((field) => {
      const ref = fieldAgain(fields, field);
      return ref === undefined ? { ...field, notFound: true } : { ...field, ref };
    }),
  }));
