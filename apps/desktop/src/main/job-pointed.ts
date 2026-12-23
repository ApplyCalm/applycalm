// The fields the person pointed at for their messages, looked up on the form's page as a fill turn
// starts, so its agent is told where each stands, or that the page shows it no more.
import { fieldsOf } from "@applycalm/browser-engine/point-fields";
import { type FieldAt, fieldAgain } from "@applycalm/browser-engine/pointed";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { PointedMessage } from "@applycalm/core/messages";
import type { ToldPointed } from "@applycalm/harness-bridge/tools/job-pointed";

/** What a turn reads for the person's words. */
export interface FieldReads {
  /**
   * The fields the form's page shows now, or none of a page it could not read. It ends at once when
   * `stops` aborts, as when the person takes the tab.
   */
  readonly fields: (stops: AbortSignal) => Promise<readonly FieldAt[]>;
}

/** The fields the tab of `reader` shows now. A page that cannot be read shows none. */
export async function fieldsNow(
  reader: Pick<PageReader, "aside"> | undefined,
  stops: AbortSignal,
): Promise<readonly FieldAt[]> {
  if (reader === undefined) return [];
  try {
    const found = await reader.aside(fieldsOf, stops);
    return "refused" in found ? [] : found.value;
  } catch (cause) {
    if (cause instanceof TypeError || cause instanceof RangeError) throw cause;
    // The page moved on as it was read. The agent hears its fields were not found, and looks.
    return [];
  }
}

/**
 * What `fields` reads while the tab is the agent's. Nothing once it is the person's, before the
 * read or after it, as the agent hears nothing of a page they drive.
 */
export async function whileAgents(
  fields: FieldReads["fields"],
  persons: () => boolean,
  stops: AbortSignal,
): Promise<readonly FieldAt[] | undefined> {
  if (persons()) return undefined;
  const found = await fields(stops);
  return persons() || stops.aborted ? undefined : found;
}

/** Each field of `pointed` with its ref among `fields`, or that it is not found, if any were read. */
export const pointedOn = (
  pointed: readonly PointedMessage[],
  fields: readonly FieldAt[] | undefined,
): ToldPointed[] =>
  pointed.map(({ words, fields: meant }) => ({
    words,
    fields: meant.map((field) => {
      if (fields === undefined) return field;
      const ref = fieldAgain(fields, field);
      return ref === undefined ? { ...field, notFound: true } : { ...field, ref };
    }),
  }));
