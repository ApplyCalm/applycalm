// What a message names with "@" besides a model, each a chip as T3 Code shows a mentioned thread.
// Over the box, a press on one shows all the agent is given of it (docs/T3_FEATURES.md §3).
import { Popover } from "@base-ui/react/popover";
import type { Mention } from "@applycalm/core/mentions";
import { BriefcaseBusiness, TriangleAlert, UserRound, X } from "lucide-react";
import { type RefObject, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { FOCUS, Icon, IconButton, useInertBehind } from "@applycalm/ui";
import { listed } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { boxes } from "./box-draft.ts";
import { draftField } from "./draft-field.ts";
import { useKept } from "./kept.ts";
import { mentionKey, withoutNameOf } from "./mention-draft.ts";
import { nameIn, titleOf, whyNothing } from "./mention-words.ts";
import { MentionFacts } from "./MentionFacts.tsx";
import { useMentionFacts } from "./use-mention-facts.ts";

const ICONS = { application: BriefcaseBusiness, entry: UserRound } as const;
const LIST = "flex max-w-full flex-wrap gap-1";
const CHIP =
  "flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-chip border bg-surface text-small text-ink";
// The list cuts what is drawn outside its edges.
const INSIDE = "focus-visible:-outline-offset-2!";

interface NameProps {
  readonly mention: Mention;
}

export const MentionIcon = ({ mention: { kind } }: NameProps) => (
  <Icon icon={ICONS[kind]} className="text-accent" />
);

/** Its role or title and its company, each name in its own direction. */
export function MentionName({ mention }: NameProps) {
  const { t } = useTranslation();
  const { org } = mention;
  const title = titleOf(t, mention);
  return (
    <>
      <bdi dir="auto" title={title} className="min-w-0 truncate">
        {title}
      </bdi>
      {org === "" ? null : (
        <bdi
          dir="auto"
          title={org}
          className="max-w-1/2 shrink-0 truncate text-small text-ink-muted"
        >
          {org}
        </bdi>
      )}
    </>
  );
}

/** What a message in the feed mentions. */
export function MentionChips({ mentions }: { readonly mentions: readonly Mention[] }) {
  const { t } = useTranslation();
  if (mentions.length === 0) return null;
  return (
    <ul
      aria-label={t("composer.mention.list")}
      data-part="mentions"
      className={`${LIST} justify-end`}
    >
      {mentions.map((mention) => (
        <li key={mentionKey(mention)} className={`${CHIP} border-line px-2`}>
          <MentionIcon mention={mention} />
          <MentionName mention={mention} />
        </li>
      ))}
    </ul>
  );
}

interface ChipProps extends NameProps {
  readonly application: string;
  readonly list: RefObject<HTMLUListElement | null>;
  readonly onRemove: () => void;
}

interface PopupProps extends Pick<ChipProps, "list"> {
  readonly facts: ReturnType<typeof useMentionFacts>["facts"];
}

/** The chip's popover, as wide as the box, since the browser's view covers what lies under it. */
function FactsPopup({ facts, list }: PopupProps) {
  const { t } = useTranslation();
  const { hold, release } = useInertBehind();
  const attach = useCallback((shown: HTMLDivElement | null) => hold(shown), [hold]);
  return (
    <Popover.Portal container={document.body}>
      <Popover.Positioner
        anchor={list}
        side="top"
        align="start"
        collisionAvoidance={{ align: "shift", fallbackAxisSide: "none" }}
        className="z-60"
      >
        <Popover.Popup
          ref={attach}
          data-part="mention-facts"
          finalFocus={() => {
            release();
            return true;
          }}
          className="mb-1 flex max-h-(--available-height) w-(--anchor-width) flex-col gap-2 overflow-hidden rounded-card border border-line bg-raised p-3 text-ink shadow-menu outline-none"
        >
          <Popover.Title className="text-body font-medium">
            {t("composer.mention.gets")}
          </Popover.Title>
          <MentionFacts facts={facts} />
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  );
}

function DraftChip({ application, mention, list, onRemove }: ChipProps) {
  const { t } = useTranslation();
  const { facts, read } = useMentionFacts({ application, mention });
  const name = nameIn(t, mention);
  const nothing = typeof facts === "object" && "gone" in facts ? facts : undefined;
  const why = nothing && whyNothing(t, nothing);
  const unnamed = nothing?.why === "deleted" && !mention.deleted;
  useEffect(() => {
    if (unnamed) boxes.change(application, (box) => withoutNameOf(box, mention));
  }, [unnamed, application, mention]);
  const says =
    why === undefined
      ? t("composer.mention.open", { name })
      : t("composer.mention.openNothing", { name, why });
  return (
    <li className={`${CHIP} border-line-strong pe-1`}>
      <Popover.Root onOpenChange={() => void read()}>
        <Popover.Trigger
          data-part="mention"
          aria-label={says}
          title={says}
          className={`flex h-full min-w-0 items-center gap-1.5 rounded-chip ps-2 pe-1 hover:bg-lit data-popup-open:bg-lit ${FOCUS} ${INSIDE}`}
        >
          {why === undefined ? (
            <MentionIcon mention={mention} />
          ) : (
            <Icon icon={TriangleAlert} className="text-attention" />
          )}
          <MentionName mention={mention} />
        </Popover.Trigger>
        <FactsPopup facts={facts} list={list} />
      </Popover.Root>
      <IconButton
        icon={X}
        size="small"
        className={INSIDE}
        name={t("composer.mention.remove", { name })}
        onClick={(event) => {
          // The next chip moves under the pointer, so a double press takes out one.
          if (event.detail <= 1) onRemove();
        }}
      />
    </li>
  );
}

/** One that loses its name keeps its key, so its open popover stays. Two may share a number. */
function chipKey(mentions: readonly Mention[], at: number): string {
  const same = mentions.map(({ kind, id }) => `${kind} ${id}`);
  const own = same[at];
  return `${own} ${same.slice(0, at).filter((one) => one === own).length}`;
}

export interface DraftMentionsProps {
  readonly draftKey: string;
  /** The one the person took out last, until the message mentions anything else. */
  readonly removed: Mention | undefined;
  readonly onRemove: (mention: Mention) => void;
}

/** What the message being written mentions, over its box as its files and fields are. */
export function DraftMentions({ draftKey, removed, onRemove }: DraftMentionsProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [{ mentions }] = useKept(boxes, draftKey);
  const list = useRef<HTMLUListElement>(null);
  const names = listed(
    mentions.map((mention) => nameIn(t, mention)),
    language,
  );
  const last = useRef(mentions.length);
  // One picked is added at the end, which can be out of sight under the rows that show.
  useEffect(() => {
    if (mentions.length > last.current) list.current?.scrollTo({ top: list.current.scrollHeight });
    last.current = mentions.length;
  }, [mentions.length]);
  const says = () => {
    if (removed) return t("composer.mention.removed", { name: nameIn(t, removed) });
    return mentions.length === 0 ? null : t("composer.mention.said", { names });
  };
  return (
    <>
      {/* The region is there before its words, so a screen reader says them when they come. */}
      <p aria-live="polite" className="sr-only">
        {says()}
      </p>
      {mentions.length === 0 ? null : (
        <ul
          ref={list}
          aria-label={t("composer.mention.list")}
          data-part="draft-mentions"
          className={`${LIST} max-h-24 overflow-y-auto`}
        >
          {mentions.map((mention, at) => (
            <DraftChip
              key={chipKey(mentions, at)}
              application={draftKey}
              mention={mention}
              list={list}
              onRemove={() => {
                onRemove(mention);
                draftField(draftKey)?.focus();
              }}
            />
          ))}
        </ul>
      )}
    </>
  );
}
