import { Combobox } from "@base-ui/react/combobox";
import { Check, Star } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Icon, IconButton } from "@applycalm/ui";
import { chordLabel, onMac } from "../shortcuts.ts";
import { Note, Words } from "./AgentTraits.tsx";
import { AccountMark, type Marks } from "./ProviderRail.tsx";
import type { Item, ModelBrowser } from "./picker-models.ts";
import { setupOf } from "./sources.ts";
import { favoriteOf } from "./starred-models.ts";

export interface ListProps {
  readonly marks: Marks;
  readonly label: string;
  readonly chosen: readonly Item[];
  readonly jumps: readonly Item[];
  readonly browser: ModelBrowser;
}

function useJumpLabel(index: number) {
  const { t } = useTranslation();
  return index < 0
    ? undefined
    : chordLabel({ letter: String(index + 1), shift: false }, onMac(), {
        ctrl: t("frame.keyCtrl"),
        shift: t("frame.keyShift"),
      });
}

interface LeadProps {
  readonly item: Item;
  readonly list: ListProps;
}

/** The provider's mark before every row, as T3 Code draws one row shape in every tab. */
function Lead({ item, list }: LeadProps) {
  return (
    <span data-part="lead" className="relative flex h-6 min-w-6 shrink-0 items-center ps-1">
      <AccountMark source={item.source} marks={list.marks} />
    </span>
  );
}

/**
 * An empty star shows on the row under the pointer or the keyboard, as T3 Code's does. In a
 * narrow picker it lies over the row until then, and takes the key's place, so a name reads whole.
 */
const UNSTARRED =
  "opacity-0 group-hover/row:opacity-100 group-has-data-highlighted/row:opacity-100 focus-visible:opacity-100 @max-[26rem]:absolute @max-[26rem]:end-0 @max-[26rem]:group-hover/row:static @max-[26rem]:group-has-data-highlighted/row:static";
const UNDER_STAR =
  "@max-[26rem]:group-hover/row:hidden @max-[26rem]:group-has-data-highlighted/row:hidden";
/** A Mac's shortcut is two signs and fits a narrower picker than "Ctrl+1" does. */
const KEY_ROOM = `${onMac() ? "@min-[22.5rem]:inline" : "@sm:inline"} ${UNDER_STAR}`;

/**
 * The note gives its room to the star, and in the narrowest picker to the name. It stays heard,
 * from the row's end, as a flex row would put it at the start.
 */
const NOTE_ROOM =
  "end-1 @max-[22.5rem]:sr-only @max-[22.5rem]:m-0 @max-[26rem]:group-hover/row:sr-only @max-[26rem]:group-hover/row:m-0 @max-[26rem]:group-has-data-highlighted/row:sr-only @max-[26rem]:group-has-data-highlighted/row:m-0";

interface RowEndProps {
  readonly item: Item;
  readonly picked: boolean;
  readonly starred: boolean;
  readonly shortcut: string | undefined;
}

/** What a row says after its name: a note such as "default", and its key. */
function RowEnd({ item, picked, starred, shortcut }: RowEndProps) {
  // The picked row's check, a star and a note each need the room of the key in a narrow picker.
  const full = picked || starred || item.note !== undefined;
  return (
    <>
      <Note choice={item} picked={picked} room={NOTE_ROOM} />
      {shortcut ? (
        <kbd
          aria-hidden="true"
          data-shortcut={shortcut}
          className={`hidden shrink-0 rounded-chip border border-line bg-surface px-1 font-sans text-meta text-ink-muted after:content-[attr(data-shortcut)] ${full ? "@min-[26rem]:inline" : KEY_ROOM}`}
        />
      ) : null}
    </>
  );
}

/**
 * The account a model is of, in a list that mixes several. Its group tells a screen reader, and the
 * narrowest picker has room for the mark alone.
 */
function AccountName({ item, view }: { readonly item: Item; readonly view: string }) {
  if (item.kind === "account" || setupOf(item.source.id) === null || view === item.source.id)
    return null;
  return (
    <bdi
      aria-hidden="true"
      className="max-w-24 truncate text-meta text-ink-muted @max-[26rem]:hidden"
    >
      {item.source.name}
    </bdi>
  );
}

export function AgentRow({ item, list }: { readonly item: Item; readonly list: ListProps }) {
  const { t } = useTranslation();
  const picked = list.chosen.some((was) => was.key === item.key);
  const index = list.jumps.findIndex((candidate) => item.key === candidate.key);
  const shortcut = useJumpLabel(index);
  const model = item.kind !== "account" && item.value !== "";
  const favorite = favoriteOf(item);
  const starred = list.browser.favorites.has(favorite);
  const name = starred
    ? t("composer.unfavorite", { model: item.label })
    : t("composer.favorite", { model: item.label });
  return (
    <div className="group/row relative flex h-8 items-center rounded-control hover:bg-lit has-data-highlighted:bg-lit">
      <Combobox.Item
        value={item}
        disabled={item.unavailable}
        aria-description={model ? name : undefined}
        title={shortcut}
        className={`flex h-full min-w-0 flex-1 items-center gap-2 @max-[26rem]:gap-1 px-1 text-start text-body outline-none aria-disabled:text-ink-muted`}
      >
        <Lead item={item} list={list} />
        <span className="flex min-w-0 flex-1 items-center gap-2 @max-[26rem]:gap-1">
          <Words choice={item} />
          <AccountName item={item} view={list.browser.view} />
          <Combobox.ItemIndicator>
            <Icon icon={Check} />
          </Combobox.ItemIndicator>
        </span>
        <RowEnd item={item} picked={picked} starred={starred} shortcut={shortcut} />
      </Combobox.Item>
      {model ? (
        <IconButton
          size="small"
          icon={Star}
          name={name}
          tabIndex={-1}
          aria-pressed={starred}
          title={t("frame.withShortcut", { name, shortcut: t("composer.starKey") })}
          aria-keyshortcuts="Alt+ArrowDown"
          disabled={list.browser.favorites.unreadable}
          className={`me-1 aria-pressed:text-link aria-pressed:[&_svg]:fill-current ${starred ? "" : UNSTARRED}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            list.browser.browse(list.browser.view);
            list.browser.favorites.toggle(favorite);
          }}
        />
      ) : null}
    </div>
  );
}
