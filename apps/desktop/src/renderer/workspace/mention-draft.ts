// What the message box names with "@" besides a model: other applications and entries of the
// profile (docs/T3_FEATURES.md §3).
import { deletedMention, type Mention, MENTIONS_MOST } from "@applycalm/core/mentions";
import type { BoxDraft } from "./box-draft.ts";

/** Names what is mentioned by all the agent's turn finds it by. */
export const mentionKey = ({ kind, id, title, org }: Mention): string =>
  JSON.stringify([kind, id, title, org]);

function joined(first: readonly Mention[], then: readonly Mention[]): readonly Mention[] {
  const held = new Set(first.map(mentionKey));
  return [...first, ...then.filter((one) => !held.has(mentionKey(one)))].slice(0, MENTIONS_MOST);
}

/** Adds what the person picked. What the draft names already, or one past the most, adds none. */
export const withMention = (box: BoxDraft, mention: Mention): BoxDraft => ({
  ...box,
  mentions: joined(box.mentions, [mention]),
});

export const withoutMentionOf = (box: BoxDraft, mention: Mention): BoxDraft => ({
  ...box,
  mentions: box.mentions.filter((held) => mentionKey(held) !== mentionKey(mention)),
});

/** Takes the name of what the person deleted out of the draft, as the store does in its messages. */
export const withoutNameOf = (box: BoxDraft, mention: Mention): BoxDraft => ({
  ...box,
  mentions: box.mentions.map((held) =>
    mentionKey(held) === mentionKey(mention) ? deletedMention(held) : held,
  ),
});

/** Puts back what a message that was not kept named, before anything the person named since. */
export const mentionsBack = (box: BoxDraft, sent: readonly Mention[]): BoxDraft => ({
  ...box,
  mentions: joined(sent, box.mentions),
});

/** The mentions as a part of a message, and no part of one that has none. */
export const withMentions = (mentions: readonly Mention[]) =>
  mentions.length === 0 ? {} : { mentions };

/** Those of `offered` a message that names `held` can still take. */
export function mentionsLeft(
  offered: readonly Mention[],
  held: readonly Mention[],
): readonly Mention[] {
  if (held.length >= MENTIONS_MOST) return [];
  const keys = new Set(held.map(mentionKey));
  return offered.filter((one) => !keys.has(mentionKey(one)));
}

/** What a search looks in: the role or the title, and the company. */
export const mentionName = ({ title, org }: Mention): string => `${title} ${org}`;
