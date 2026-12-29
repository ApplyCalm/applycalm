// Which cards of an application's feed wait for the person, for the kind Your turn shows.
import { kindOf, type TurnKind } from "../frame/waiting-now.ts";
import type { Application, FeedItem } from "../preview/model.ts";

/** Whether `item` is a card of `kind`, whoever it waits for. */
function isOf(item: FeedItem, kind: Exclude<TurnKind, "rest">): boolean {
  // A form whose site was taken back asks for that site again on its own card.
  if (kind === "addresses")
    return item.kind === "site" || (item.kind === "ready" && item.gone === "siteTaken");
  if (kind === "changes") return item.kind === "cv";
  // The agent can ask in a request of its own too, whose card takes the answers.
  if (kind === "questions")
    return (
      item.kind === "question" ||
      (item.kind === "approval" && item.waiting?.ask.kind === "questions")
    );
  return item.kind === "ready" || item.kind === "pack" || item.kind === "emailDraft";
}

/** Whether nobody has answered `item` yet, and it is no record of something past. */
function waits(item: FeedItem): boolean {
  if (item.kind === "site") return item.answer === undefined && item.closed !== true;
  if (item.kind === "cv") return item.approvedAt === undefined;
  if (item.kind === "question") return item.sentAt === undefined && item.closed !== true;
  if (item.kind === "approval") return item.waiting !== undefined;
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

/**
 * The cards of `application` for its row on the page. None are "due" once it waits for this no
 * more, as after the last answer, while its row stays until the list is read again. A question among
 * `hides`, which the page asks for several forms at once, has no card here.
 */
export function cardsOf(
  { feed, waiting }: Pick<Application, "feed" | "waiting">,
  kind: Exclude<TurnKind, "rest">,
  hides: ReadonlySet<number> = new Set(),
): { readonly due: boolean; readonly cards: readonly FeedItem[] } {
  const due = waiting !== undefined && kindOf({ waiting }) === kind;
  const cards = waitingCards(feed, kind).filter(
    (item) => item.kind !== "question" || !hides.has(item.number ?? 0),
  );
  return { due, cards };
}
