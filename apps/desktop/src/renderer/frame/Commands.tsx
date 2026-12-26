import { Autocomplete } from "@base-ui/react/autocomplete";
import { Dialog } from "@base-ui/react/dialog";
import {
  FOCUS,
  type Hue,
  Icon,
  measureEdges,
  type NavigationItem,
  PAGE_ICON,
  useFrame,
  useInertBehind,
} from "@applycalm/ui";
import {
  AppWindow,
  ChevronRight,
  type LucideIcon,
  PanelLeft,
  Search,
  SquarePen,
  TextSearch,
} from "lucide-react";
import { use, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { plainText } from "../answers/search.ts";
import { useReportCommand } from "../report/use-report-command.ts";
import { sectionItems } from "../settings/sections.ts";
import {
  chordLabel,
  type Chord,
  FIND,
  heldOrComposing,
  NEW_APPLICATION,
  numberPressed,
  onMac,
  PALETTE,
  popupOverApp,
  pressedChord,
  SETTINGS,
  USAGE,
  SIDEBAR_TOGGLE,
} from "../shortcuts.ts";
import { type Choice, focusAfter } from "./command-focus.ts";
import { CommandDismissed } from "./covered.ts";
import { FindRequest } from "./find-request.ts";
import { useFrameData } from "./frame-data.ts";
import { MENU_SIZE, menuPlace } from "./menu-place.ts";
import { useFade } from "./use-fade.ts";
import { commandOrder } from "./working-on.ts";
import { type JobActions, useJobGroup } from "./JobActions.tsx";
import { type SearchActions, useSearchGroup } from "./SearchActions.tsx";

interface Row {
  readonly id: string;
  readonly anchor: HTMLElement;
  readonly picked: (() => void) | undefined;
}

type Menu = Row | "palette";

export function useCommands() {
  const [menu, setMenu] = useState<Menu>();
  const dismissed = use(CommandDismissed);
  useEffect(() => {
    const press = (event: globalThis.KeyboardEvent) => {
      if (heldOrComposing(event) || !pressedChord(event, onMac(), PALETTE) || popupOverApp())
        return;
      event.preventDefault();
      setMenu("palette");
    };
    const moved = () => setMenu(undefined);
    addEventListener("keydown", press);
    addEventListener("hashchange", moved);
    return () => {
      removeEventListener("keydown", press);
      removeEventListener("hashchange", moved);
    };
  }, []);
  useLayoutEffect(() => {
    if (!menu || menu === "palette") return undefined;
    const observer = new ResizeObserver(() => {
      if (!menu.anchor.getClientRects().length) setMenu(undefined);
    });
    observer.observe(menu.anchor);
    return () => observer.disconnect();
  }, [menu]);
  return {
    menu,
    close: (event?: Event) => {
      dismissed?.(event);
      setMenu(undefined);
    },
    onRow: (id: string, anchor: HTMLElement, picked: Row["picked"]) =>
      setMenu({ id, anchor, picked }),
  };
}

interface Action {
  readonly run: () => void;
}

/** A command that opens its own list in place of the menu's, as T3 Code's Snooze does. */
interface Opens {
  readonly choices: Group;
}

export type Command = CommandLook & (Action | Opens);

interface CommandLook {
  readonly id?: string;
  readonly label: string;
  readonly icon: LucideIcon;
  /** A page keeps the hue its icon has in the sidebar. */
  readonly hue?: Hue;
  /** The row stays in view and takes the focus back, or gives it to the field it turns to. */
  readonly keepRow?: true | "field";
  readonly shortcut?: Chord;
  readonly terms?: string;
  readonly detail?: string;
  /** Draws it as the choice that removes, as T3 Code's menu draws Delete. */
  readonly danger?: boolean;
  /** Why it can't be chosen now. It stays in the list and says so. */
  readonly off?: string | undefined;
}

interface Group {
  readonly label: string;
  readonly items: readonly Command[];
}

interface Props {
  readonly jobs: JobActions;
  readonly searches: SearchActions;
  readonly menu: Menu;
  readonly current: string | undefined;
  readonly pages: readonly NavigationItem[];
  readonly close: (event?: Event) => void;
}

const go = (href: string) => () => {
  location.hash = href;
};
const visit = (page: NavigationItem) => ({
  label: page.name,
  icon: page.icon,
  hue: page.hue,
  ...(page.id === "settings" ? { shortcut: SETTINGS } : {}),
  ...(page.id === "usage" ? { shortcut: USAGE } : {}),
  run: go(page.href),
});

function useApplications(query: string) {
  const { workingOn, base } = useFrameData();
  const [opened, setOpened] = useState(() => commandOrder(workingOn));
  const jobs = commandOrder(workingOn, opened);
  if (!opened.length && jobs.length) setOpened(jobs);
  const recent = query === "" ? jobs.slice(0, 12) : jobs;
  return recent.map((job): Command => ({
    id: job.id,
    label: job.role,
    detail: job.company,
    icon: AppWindow,
    hue: "indigo",
    run: go(`${base}workspace/${job.id}`),
  }));
}

function useGroups({ menu, current, pages, jobs, searches }: Props, query: string, opened?: Group) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  const sidebar = useFrame();
  const request = use(FindRequest);
  const id = menu === "palette" ? current : menu.id;
  const href =
    menu === "palette" && !location.hash.startsWith("#applications/")
      ? location.hash
      : `${base}workspace/${id}`;
  const find = {
    label: t("find.label"),
    icon: TextSearch,
    ...(menu === "palette" ? { shortcut: FIND } : {}),
    terms: t("commands.findTerms"),
    run: () => {
      if (id !== undefined) request?.ask(id, href);
    },
  };
  const actions: Command[] = [
    ...(id === undefined ? [] : [find]),
    {
      label: t("start.newApplication"),
      icon: SquarePen,
      shortcut: NEW_APPLICATION,
      run: go(`${base}workspace/new`),
    },
    {
      label: sidebar.shown ? t("frame.hideSidebar") : t("frame.showSidebar"),
      icon: PanelLeft,
      shortcut: SIDEBAR_TOGGLE,
      run: sidebar.toggle,
    },
    ...pages.map(visit),
    useReportCommand(),
  ];
  const applications = useApplications(query);
  const groups: Group[] = [{ label: t("commands.actions"), items: actions }];
  if (!query.startsWith(">")) {
    groups.push({
      label: query === "" ? t("commands.recent") : t("frame.workingOn"),
      items: applications,
    });
    if (query !== "")
      groups.push({ label: t("frame.settings"), items: sectionItems(t, base).map(visit) });
  }
  const target = menu === "palette" ? undefined : menu;
  const job = useJobGroup(target, find, jobs);
  const row = useSearchGroup(target, searches) ?? job;
  const filtered = matches(menu === "palette" ? groups : [opened ?? row], query);
  return {
    filtered,
    find: menu === "palette" && id !== undefined ? find : undefined,
    title: menu === "palette" ? t("commands.title") : row.label,
  };
}

function matches(groups: Group[], query: string) {
  const terms = plainText(query.replace(/^>/, "")).split(" ");
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const words = plainText([item.label, item.detail, item.terms].join(" "));
        return terms.every((term) => words.includes(term));
      }),
    }))
    .filter((group) => group.items.length > 0);
}

type Pick = (item: Command, event?: Event) => void;

const PLAIN = "data-highlighted:bg-lit";
const DANGER = "text-danger data-highlighted:bg-lit";

function Entry({ item, pick }: { readonly item: Command; readonly pick: Pick }) {
  const { t } = useTranslation();
  const colour = item.hue === undefined ? "" : PAGE_ICON[item.hue];
  const words = { ctrl: t("frame.keyCtrl"), shift: t("frame.keyShift") };
  return (
    <Autocomplete.Item
      value={item}
      aria-disabled={item.off === undefined ? undefined : true}
      aria-description={item.off}
      title={item.off}
      onClick={(event) => pick(item, event.nativeEvent)}
      className={`flex h-9 cursor-pointer items-center gap-2 rounded-control px-2 text-body outline-none aria-disabled:cursor-default aria-disabled:text-line-strong ${item.danger ? DANGER : PLAIN}`}
    >
      <Icon icon={item.icon} pointing={item.icon === PanelLeft} className={colour} />
      <span className="min-w-0 flex-1 truncate" title={item.off ?? item.label}>
        <bdi>{item.label}</bdi>
      </span>
      {item.detail === undefined ? null : (
        <bdi className="max-w-1/2 truncate text-small text-ink-muted" title={item.detail}>
          {item.detail}
        </bdi>
      )}
      {"choices" in item ? <Icon icon={ChevronRight} pointing className="text-ink-muted" /> : null}
      {item.shortcut === undefined ? null : (
        <kbd className="text-small text-ink-muted">{chordLabel(item.shortcut, onMac(), words)}</kbd>
      )}
    </Autocomplete.Item>
  );
}

function Hints() {
  const { t } = useTranslation();
  return (
    <div className="flex gap-4 border-t border-line px-2 py-2 text-small text-ink-muted">
      <span>{t("commands.navigate")}</span>
      <span>{t("commands.choose")}</span>
      <span>{t("commands.close")}</span>
    </div>
  );
}

function useKeys(props: Props, pick: Pick, find: Command | undefined, groups: Group[]) {
  const keys = useEffectEvent((event: KeyboardEvent) => {
    const mac = onMac();
    if (heldOrComposing(event)) return;
    if (event.key === "Escape" || pressedChord(event, mac, PALETTE)) {
      event.preventDefault();
      event.stopPropagation();
      props.close();
      return;
    }
    if (find && pressedChord(event, mac, FIND)) {
      event.preventDefault();
      event.stopPropagation();
      pick(find);
    }
    const number = props.menu === "palette" ? numberPressed(event, mac) : undefined;
    if (number === undefined) return;
    const item = groups.flatMap((group) => group.items)[number - 1];
    if (item) {
      event.preventDefault();
      pick(item);
    }
  });
  useLayoutEffect(() => {
    document.addEventListener("keydown", keys, true);
    return () => document.removeEventListener("keydown", keys, true);
  }, []);
}

interface ChoicesProps {
  readonly groups: Group[];
  readonly search: string;
  readonly query: string;
  readonly setQuery: (text: string) => void;
  readonly pick: Pick;
}

function Choices({ groups, search, query, setQuery, pick }: ChoicesProps) {
  const { t } = useTranslation();
  const list = useFade();
  return (
    <Autocomplete.Root
      inline
      open
      keepHighlight
      autoHighlight="always"
      items={groups}
      filter={null}
      value={query}
      onValueChange={setQuery}
    >
      <div className="relative m-2 flex items-center">
        <Icon icon={Search} className="pointer-events-none absolute start-3 text-ink-muted" />
        <Autocomplete.Input
          autoFocus
          aria-label={search}
          placeholder={search}
          className={`h-9 w-full rounded-control border border-line-strong bg-surface ps-9 pe-3 text-body placeholder:text-ink-muted [unicode-bidi:plaintext] ${FOCUS}`}
        />
      </div>
      <Autocomplete.Empty className="px-2 py-2 text-small text-ink-muted empty:hidden">
        {t("picker.none")}
      </Autocomplete.Empty>
      <Autocomplete.List
        ref={list}
        onScroll={(event) => measureEdges(event.currentTarget)}
        className="working-list min-h-0 overflow-y-auto px-2 pb-2"
      >
        {(group: Group) => (
          <Autocomplete.Group key={group.label} items={group.items}>
            <Autocomplete.GroupLabel className="truncate px-2 pt-2 pb-1 text-small text-ink-muted">
              <bdi>{group.label}</bdi>
            </Autocomplete.GroupLabel>
            <Autocomplete.Collection>
              {(item: Command) => <Entry key={item.id ?? item.label} item={item} pick={pick} />}
            </Autocomplete.Collection>
          </Autocomplete.Group>
        )}
      </Autocomplete.List>
    </Autocomplete.Root>
  );
}

const PALETTE_PLACE = "inset-x-0 top-1/6 mx-auto w-full max-w-xl max-h-2/3";

export function Commands(props: Props) {
  const { menu, close } = props;
  const { t } = useTranslation();
  const { hold, release } = useInertBehind();
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<Group>();
  const { filtered, find, title } = useGroups(props, query.trim(), opened);
  const chosen = useRef<Choice>(undefined);
  const frame = useFrame();
  const pick: Pick = (item, event) => {
    if (item.off !== undefined) return;
    if ("choices" in item) {
      setQuery("");
      setOpened(item.choices);
      return;
    }
    const stay = item.run === frame.toggle || (item.id !== undefined && item.id === props.current);
    chosen.current = item.keepRow ?? (stay ? "stay" : "leave");
    close(event);
    if (menu !== "palette") {
      if (!item.keepRow) menu.picked?.();
    } else if (item.run !== frame.toggle) frame.hideOverlay();
    item.run();
  };
  useKeys(props, pick, find, filtered);
  const palette = menu === "palette";
  const search = palette ? t("commands.search") : t("picker.search");
  return (
    <Dialog.Root
      open
      onOpenChange={(next, details) => {
        if (!next) close(details.event);
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={`fixed inset-0 z-40 ${palette ? "bg-(--shade)" : ""}`} />
        <Dialog.Popup
          ref={hold}
          style={palette ? undefined : menuPlace(menu.anchor)}
          finalFocus={() => {
            release();
            return focusAfter(palette ? undefined : menu.anchor, chosen.current);
          }}
          className={`fixed z-50 flex flex-col rounded-card border border-line bg-raised text-ink shadow-menu outline-none ${palette ? PALETTE_PLACE : MENU_SIZE}`}
        >
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          <Choices
            key={opened?.label}
            groups={filtered}
            search={search}
            query={query}
            setQuery={setQuery}
            pick={pick}
          />
          {palette ? <Hints /> : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
