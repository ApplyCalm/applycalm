import { Combobox } from "@base-ui/react/combobox";
import { Check, Star } from "lucide-react";
import { type KeyboardEvent, type ReactNode, type RefObject, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button, Icon, IconButton, SearchBox } from "@applycalm/ui";
import type { Agent } from "../../shared/job.ts";
import { pickerWords } from "../picker-words.ts";
import type { CodexView } from "../settings/providers/provider-status.ts";
import { chordLabel, heldOrComposing, onMac } from "../shortcuts.ts";
import { HEADING, Note, type PickPart, Words } from "./AgentTraits.tsx";
import { modelsStatus } from "./agent-pick.ts";
import { ModelMark, ProviderRail } from "./ProviderRail.tsx";
import {
  accountOf,
  favoriteOf,
  type Item,
  type ItemGroup,
  type ModelBrowser,
  selected,
} from "./picker-models.ts";

interface ListProps {
  readonly codex: ReactNode;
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

function ListItem({ item, list }: { readonly item: Item; readonly list: ListProps }) {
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
    <div className="flex h-8 items-center rounded-control hover:bg-sunken has-data-highlighted:bg-sunken">
      <Combobox.Item
        value={item}
        aria-description={model ? name : undefined}
        title={shortcut}
        className="flex h-full min-w-0 flex-1 items-center gap-1 px-1 text-start text-body outline-none aria-selected:font-medium"
      >
        {model ? (
          <span className="hidden shrink-0 text-ink-muted @sm:block">
            <ModelMark source={item.source} codex={list.codex} />
          </span>
        ) : null}
        <Words grow choice={item} />
        <Note choice={item} picked={picked} />
        <Combobox.ItemIndicator>
          <Icon icon={Check} />
        </Combobox.ItemIndicator>
        {shortcut ? (
          <kbd
            aria-hidden="true"
            data-shortcut={shortcut}
            className={`hidden shrink-0 rounded-chip bg-raised px-1 font-sans text-meta text-ink-muted after:content-[attr(data-shortcut)] ${onMac() ? "@min-[22.5rem]:inline" : "@sm:inline"}`}
          />
        ) : null}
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
          className="aria-pressed:text-accent-ink aria-pressed:[&_svg]:fill-current"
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

/** Why the models column lists no model of the account, said as it changes. */
function ModelsStatus({ catalog, pi }: { readonly catalog: CodexView; readonly pi: boolean }) {
  const { t } = useTranslation();
  const words = {
    checking: t("composer.checkingModels"),
    failed: pi ? t("settings.providers.pi.failed") : t("composer.modelsFailed"),
    homeChanged: t("composer.homeChanged"),
  };
  const why = modelsStatus(catalog);
  return (
    <Combobox.Status className="px-1 text-small text-ink-muted empty:hidden not-empty:py-1.5">
      {why === undefined ? null : words[why]}
    </Combobox.Status>
  );
}

interface AgentListProps {
  readonly codex: ReactNode;
  readonly agent: Agent;
  readonly browser: ModelBrowser;
  readonly onPick: PickPart;
  /** After a model is picked, the model in use too, so its levels can take the focus (T3 Code). */
  readonly onModelPicked: (model: string | null, account: string | null) => void;
  readonly search: {
    readonly query: string;
    readonly setQuery: (query: string) => void;
    readonly takeTyped: () => string;
  };
  readonly searchRef: RefObject<HTMLInputElement | null>;
  readonly onClose: () => void;
}

/** What a pick of an item does: the agent takes it, and the picker stays open. */
function usePick(props: AgentListProps) {
  return (item: Item | undefined) => {
    if (item === undefined) return;
    const { browser } = props;
    if (
      props.search.query &&
      browser.view !== "all" &&
      (browser.view !== "favorites" || !browser.favorites.has(favoriteOf(item)))
    )
      browser.browse(item.source.id);
    const change = browser.change(item);
    if (change) props.onPick(change);
    if (item.kind === "model" || item.kind === "pi")
      props.onModelPicked(item.value || null, accountOf(item.source.id));
  };
}

/**
 * The item a pick changed: the one it added, or the one in use, which Base UI lets go of when it
 * is picked again, as a list of many picks does.
 */
const pickedOf = (chosen: readonly Item[], next: readonly Item[]): Item | undefined =>
  next.find((item) => !chosen.some((was) => was.key === item.key)) ??
  chosen.find((was) => !next.some((item) => item.key === was.key));

/** The list's groups, each under its heading. The later group's rule is drawn in its heading. */
function Groups(list: ListProps) {
  return (
    <Combobox.List aria-label={list.label} className="min-h-0 overflow-y-auto">
      {(group: ItemGroup) => (
        <Combobox.Group key={group.id} items={group.items} className="group/pick">
          <Combobox.GroupLabel className={`${HEADING} border-line group-not-first/pick:border-t`}>
            <span
              dir={group.id.startsWith("codex-") ? "auto" : undefined}
              className="truncate"
              title={group.label}
            >
              {group.label}
            </span>
          </Combobox.GroupLabel>
          <Combobox.Collection>
            {(item: Item) => <ListItem key={item.key} item={item} list={list} />}
          </Combobox.Collection>
        </Combobox.Group>
      )}
    </Combobox.List>
  );
}

function useJumps(
  list: ListProps,
  props: AgentListProps,
  select: (id: string) => void,
  pick: ReturnType<typeof usePick>,
) {
  useEffect(() => {
    const press = (event: globalThis.KeyboardEvent) => {
      if (
        heldOrComposing(event) ||
        event.altKey ||
        event.metaKey !== onMac() ||
        event.ctrlKey === onMac()
      )
        return;
      const tabs = ["favorites", "all", ...list.browser.sources.map((source) => source.id)];
      const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      if (event.shiftKey && offset) {
        event.preventDefault();
        event.stopPropagation();
        select(
          tabs[(tabs.indexOf(list.browser.view) + offset + tabs.length) % tabs.length] ?? "all",
        );
      } else if (!event.shiftKey && /^Digit[1-9]$/.test(event.code)) {
        event.preventDefault();
        event.stopPropagation();
        const item = list.jumps[Number(event.code.slice(-1)) - 1];
        if (item) {
          props.search.setQuery("");
          pick(item);
        }
      }
    };
    addEventListener("keydown", press, true);
    return () => removeEventListener("keydown", press, true);
  }, [list, props, select, pick]);
}

function useVisible(props: AgentListProps) {
  const { t } = useTranslation();
  const { contains } = Combobox.useFilter();
  const { browser, search } = props;
  const query = search.query.trim().normalize("NFC");
  const status = query ? browser.searchStatus : browser.status;
  const groups = (query ? browser.searchGroups : browser.shown)
    .filter(
      (group) => status !== "loading" || browser.piStatus === "loading" || group.id === "accounts",
    )
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          contains(item.label.normalize("NFC"), query) ||
          (item.alias && contains(item.alias.normalize("NFC"), query)),
      ),
    }))
    .filter((group) => group.items.length);
  const items = groups.flatMap((group) => group.items);
  const chosen = items.filter((item) => selected(props.agent, item));
  const jumps =
    status === "loading"
      ? []
      : items.filter((item) => item.kind !== "account" && item.value !== "").slice(0, 9);
  return {
    groups,
    chosen,
    jumps,
    browser,
    status,
    codex: props.codex,
    label: t("composer.selectModel"),
  };
}

function searchKeys(event: KeyboardEvent<HTMLDivElement>, close: () => void) {
  if (!(event.target instanceof HTMLInputElement)) return;
  if (event.nativeEvent.isComposing) return;
  if (event.shiftKey || event.ctrlKey || event.metaKey) return;
  const popup = event.currentTarget.closest("[data-part=agent-popup]");
  const towardRail = event.currentTarget.matches(":dir(rtl)") ? "ArrowRight" : "ArrowLeft";
  if (event.altKey && event.key === "ArrowDown") {
    if (!event.repeat) popup?.querySelector<HTMLElement>("[data-highlighted] + button")?.click();
  } else if (
    event.altKey ? event.key === "ArrowUp" : !event.target.value && event.key === towardRail
  ) {
    popup?.querySelector<HTMLElement>("[role=toolbar] [aria-pressed=true]")?.focus();
  } else if (event.key === "Escape") {
    close();
  } else return;
  event.preventDefault();
  event.stopPropagation();
}

function FavoriteStatus({
  browser,
  searching,
}: {
  readonly browser: ModelBrowser;
  readonly searching: boolean;
}) {
  const { t } = useTranslation();
  const { favorites, available } = browser;
  const missing =
    browser.view === "favorites" &&
    !searching &&
    browser.status === undefined &&
    available.length < favorites.entries.length;
  return (
    <>
      {favorites.error ? (
        <p role="alert" className="px-1 text-small text-danger">
          {favorites.unreadable ? t("composer.favoriteReadError") : t("composer.favoriteError")}
        </p>
      ) : null}
      {favorites.unreadable ? (
        <Button size="small" className="mx-1 px-1!" onClick={favorites.retry}>
          {t("composer.retryFavorites")}
        </Button>
      ) : null}
      {missing ? (
        <Button
          size="small"
          className="mx-1 h-auto! min-h-8 px-1! text-start"
          onClick={() => {
            browser.browse("favorites");
            favorites.save(available);
          }}
        >
          {t("composer.removeMissing")}
        </Button>
      ) : null}
    </>
  );
}

function EmptyModels({
  browser,
  searching,
}: {
  readonly browser: ModelBrowser;
  readonly searching: boolean;
}) {
  const { t } = useTranslation();
  const saved = browser.view === "favorites" && !searching;
  if (saved && browser.status !== undefined) return null;
  const empty = browser.favorites.entries.length
    ? t("composer.missingFavorites")
    : t("composer.noFavorites");
  return (
    <Combobox.Empty className="px-1 py-1.5 text-small text-ink-muted empty:hidden">
      {saved ? empty : pickerWords(t).none}
    </Combobox.Empty>
  );
}

/** The accounts and the models, under a box that narrows both. A pick keeps the picker open. */
export function AgentList(props: AgentListProps) {
  const { t } = useTranslation();
  const list = useVisible(props);
  const { groups, chosen, browser, status } = list;
  const pick = usePick(props);
  const select = (id: string) => {
    browser.browse(id);
    props.search.setQuery("");
    props.searchRef.current?.focus();
  };
  useJumps(list, props, select, pick);

  return (
    <>
      <ProviderRail codex={props.codex} browser={browser} select={select} close={props.onClose} />
      <Combobox.Root
        inline
        open
        multiple
        items={groups}
        value={chosen}
        onValueChange={(next: Item[]) => pick(pickedOf(chosen, next))}
        inputValue={props.search.query}
        onInputValueChange={props.search.setQuery}
        autoHighlight
        isItemEqualToValue={(item: Item, value: Item) => item.key === value.key}
        itemToStringLabel={(item: Item) => item.label}
        filter={null}
      >
        <div
          data-part="agent-models"
          onKeyDownCapture={(event) => searchKeys(event, props.onClose)}
          className="flex min-h-0 min-w-0 flex-1 flex-col p-1"
        >
          <SearchBox
            query={props.search.query}
            words={pickerWords(t)}
            takeTyped={props.search.takeTyped}
            inputRef={props.searchRef}
          />
          {status === "loading" ? null : (
            <EmptyModels browser={browser} searching={!!props.search.query.trim()} />
          )}
          <Groups {...list} />
          {status === undefined ? null : (
            <ModelsStatus
              catalog={status}
              pi={
                browser.piStatus === "failed" && (browser.checkingPi || !!props.search.query.trim())
              }
            />
          )}
          <FavoriteStatus browser={browser} searching={!!props.search.query.trim()} />
        </div>
      </Combobox.Root>
    </>
  );
}
