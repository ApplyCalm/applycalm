// The cards of an application of another computer, as the desktop's own cards take them.
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { FeedItem } from "../preview/model.ts";

type Item<K extends FeedItem["kind"]> = Extract<FeedItem, { readonly kind: K }>;

/** A question that waits. The other computer says nothing of when the agent asked it. */
export function questionItem(
  asked: PhoneJob["questions"][number],
): Omit<Item<"question">, "at" | "kind"> {
  const { saveable, ...card } = asked;
  return { ...card, saved: false, ...(saveable ? {} : { saveable }) };
}

export const siteItem = ({ asked, ...card }: NonNullable<PhoneJob["site"]>): Item<"site"> => ({
  kind: "site",
  at: new Date(asked),
  ...card,
});
