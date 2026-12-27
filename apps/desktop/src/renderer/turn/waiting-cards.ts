// Which cards of an application's feed wait for the person, for the kind Your turn shows.
import type { TurnKind } from "../frame/waiting-now.ts";
import type { FeedItem } from "../preview/model.ts";

/** Whether `item` is a card of `kind`, whoever it waits for. */
function isOf(item: FeedItem, kind: Exclude<TurnKind, "rest">): boolean {
  if (kind === "addresses") return item.kind === "site";
  if (kind === "changes") return item.kind === "cv";
  if (kind === "questions") return item.kind === "question";
  return item.kind === "ready" || item.kind === "pack" || item.kind === "emailDraft";
}

/** Whether nobody has answered `item` yet, and it is no record of something past. */
function waits(item: FeedItem): boolean {
  if (item.kind === "site") return item.answer === undefined;
  if (item.kind === "cv") return item.approvedAt === undefined;
  if (item.kind === "question") return item.sentAt === undefined && item.closed !== true;
  if (item.kind === "ready") return item.sent !== "yes" && item.gone !== "over";
  return (item.kind === "pack" || item.kind === "emailDraft") && item.earlier !== true;
}

/** Every open question, or the one last card of another kind while it waits. */
export function waitingCards(
  feed: readonly FeedItem[],
  kind: Exclude<TurnKind, "rest">,
): readonly FeedItem[] {
  const cards = feed.filter((item) => isOf(item, kind));
  return (kind === "questions" ? cards : cards.slice(-1)).filter(waits);
}
