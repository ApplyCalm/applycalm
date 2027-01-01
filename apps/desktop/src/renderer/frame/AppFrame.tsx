import {
  type Dock,
  Frame,
  type NavigationItem,
  PersonMenu,
  RenamingContext,
  Sidebar,
} from "@applycalm/ui";
import { Schema } from "effect";
import type { TFunction } from "i18next";
import {
  AppWindow,
  BriefcaseBusiness,
  FileText,
  MessagesSquare,
  Monitor,
  SearchCheck,
  Settings,
  UserRound,
} from "lucide-react";
import { type ContextType, type ReactNode, use, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppearanceSchema, LanguageSchema } from "../../shared/settings.ts";
import { agentOn, hrefOf } from "../applications/live-record.ts";
import { AgentStep, NextStep } from "../applications/NextStep.tsx";
import { count, sinceShort, snoozeEnd } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { screenLanguages } from "../language-names.ts";
import { OTHER_ROUTE } from "../other/other-route.ts";
import { computerTitle } from "../other/other-words.ts";
import { pickerWords } from "../picker-words.ts";
import { isSettings } from "../settings/sections.ts";
import {
  asksNewApplication,
  heldOrComposing,
  NEW_APPLICATION,
  onMac,
  popupOverApp,
  pressedChord,
  SIDEBAR_TOGGLE,
  withShortcut,
} from "../shortcuts.ts";
import type { SettingsState } from "../use-settings.ts";
import { useAppKeys } from "./app-keys.ts";
import { useCopiedId } from "./copied-id.ts";
import { CoveredContext } from "./covered.ts";
import { Commands, useCommands } from "./Commands.tsx";
import { useJobActions } from "./JobActions.tsx";
import { ErrorNotice } from "./ErrorNotice.tsx";
import { KeptWorkspaceNotice } from "./KeptWorkspaceNotice.tsx";
import { ReportContext } from "../report/report-context.ts";
import { keepTogether } from "./families.ts";
import { useForkMarks } from "./fork-marks.ts";
import { type FrameData, useFrameData } from "./frame-data.ts";
import { workingRows } from "./line-rows.ts";
import { JobLinkNotice } from "./JobLinkNotice.tsx";
import { PaneDragContext } from "./pane-drag.ts";
import { useSettledOpen, useSidebarLayout } from "./pane-store.ts";
import { RestoreHandle, SidebarEdge } from "./SidebarEdges.tsx";
import { nextWaiting, NextWaitingContext } from "./next-waiting.ts";
import { OutsideRow } from "./OutsideRow.tsx";
import { useSidebarSearchWords } from "./sidebar-search.tsx";
import { useRowDrop } from "./use-row-drop.ts";
import { useUndo } from "./use-undo.ts";
import { RowMenuContext } from "./row-menu.ts";
import { useSearchActions } from "./SearchActions.tsx";
import { shownOrder } from "./search-groups.ts";
import { useSignedPages } from "./page-signs.ts";
import { useSearchFolders } from "./use-search-folders.tsx";
import { isUnread, useVisits } from "./visits.ts";
import { UpdateLine, useUpdateWaits } from "./UpdateLine.tsx";
import { WaitingLine } from "./WaitingLine.tsx";

export type Destination =
  | "find"
  | "applications"
  | "other"
  | "workspace"
  | "profile"
  | "cv"
  | "answers"
  | "settings";

export function destinationName(t: TFunction, destination: Destination): string {
  const names: Record<Destination, string> = {
    find: t("frame.find"),
    applications: t("frame.applications"),
    other: t("other.title"),
    workspace: t("frame.workspace"),
    profile: t("frame.profile"),
    cv: t("frame.cv"),
    answers: t("frame.answers"),
    settings: t("frame.settings"),
  };
  return names[destination];
}

/** The pages. That of the other computer is there once this one opens its applications. */
function destinations(t: TFunction, { base, other }: FrameData): NavigationItem[] {
  const items = [
    { id: "find", icon: SearchCheck, hue: "copper", href: `${base}find` },
    { id: "applications", icon: BriefcaseBusiness, hue: "copper", href: `${base}applications` },
    { id: "other", icon: Monitor, hue: "sky", href: `${base}${OTHER_ROUTE}` },
    { id: "workspace", icon: AppWindow, hue: "indigo", href: `${base}workspace` },
    { id: "profile", icon: UserRound, hue: "green", href: `${base}profile` },
    { id: "cv", icon: FileText, hue: "pink", href: `${base}cv` },
    { id: "answers", icon: MessagesSquare, hue: "sky", href: `${base}answers` },
    { id: "settings", icon: Settings, hue: "teal", href: `${base}settings` },
  ] as const;
  return items
    .filter(({ id }) => id !== "other" || other?.state === "paired")
    .map((item) => ({
      ...item,
      name: item.id === "other" ? computerTitle(t, other) : destinationName(t, item.id),
    }));
}

const isLanguage = Schema.is(LanguageSchema);
const isAppearance = Schema.is(AppearanceSchema);

function Person({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const { settings, choose } = state;
  const { person } = useFrameData();
  const language = {
    label: t("settings.language.label"),
    selected: settings.language,
    choices: screenLanguages(),
    onPick: (value: string) => {
      if (isLanguage(value)) choose({ language: value });
    },
  };
  const appearance = {
    label: t("settings.appearance.label"),
    selected: settings.appearance,
    choices: [
      { value: "light", label: t("settings.appearance.light") },
      { value: "dark", label: t("settings.appearance.dark") },
      { value: "system", label: t("settings.appearance.system") },
    ],
    onPick: (value: string) => {
      if (isAppearance(value)) choose({ appearance: value });
    },
  };
  return (
    <PersonMenu
      initial={person?.initial}
      name={person?.first ?? t("frame.you")}
      groups={[language, appearance]}
      words={pickerWords(t)}
    />
  );
}

/**
 * T3 Code's mod+N and mod+Shift+O, heard on every page: they open a new application. A menu or a
 * dialog keeps the keys while it is open.
 */
function useNewApplicationKeys(open: () => void): void {
  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      if (heldOrComposing(event) || !asksNewApplication(event, onMac()) || popupOverApp()) return;
      event.preventDefault();
      open();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [open]);
}

/** The button that starts a new application, and its shortcut, which works on every page. */
function useNewApplication(base: string) {
  const { t } = useTranslation();
  const openNew = useCallback(() => {
    location.hash = `${base}workspace/new`;
  }, [base]);
  useNewApplicationKeys(openNew);
  const name = t("start.newApplication");
  return { name, hint: withShortcut(t, name, NEW_APPLICATION), onOpen: openNew };
}

/** T3 Code's mod+B: it shows or hides the sidebar, unless a menu or a dialog keeps the keys. */
const isToggle = (event: KeyboardEvent): boolean =>
  !heldOrComposing(event) && pressedChord(event, onMac(), SIDEBAR_TOGGLE) && !popupOverApp();

/** The sidebar's buttons' names, each with the shortcut its hover shows, where `asks` waits there. */
function useSidebarNames(byCard: boolean, asks: string | undefined) {
  const { t } = useTranslation();
  const job = useFrameData().outside?.job;
  // On the page with the card there is nothing the sidebar could add.
  const outside = job === undefined || byCard ? undefined : t("notice.outsideJob");
  const told = [outside, asks, useUpdateWaits()].filter((words) => words !== undefined);
  const waits =
    told.length === 0
      ? undefined
      : told.reduce((before, after) =>
          t("frame.signs.outsideToo", { outside: before, asks: after }),
        );
  const show = waits === undefined ? t("frame.showSidebar") : t("frame.signs.show", { waits });
  const hide = t("frame.hideSidebar");
  return {
    show,
    showHint: withShortcut(t, show, SIDEBAR_TOGGLE),
    hide,
    hideHint: withShortcut(t, hide, SIDEBAR_TOGGLE),
    waits,
  };
}

/** The sidebar beside the panes, with the handles that size it and bring it back. */
function useDock(): Dock {
  const layout = useSidebarLayout();
  return {
    width: layout.width,
    open: layout.open,
    onOpen: layout.setOpen,
    edge: <SidebarEdge layout={layout} />,
    restore: <RestoreHandle layout={layout} />,
  };
}

function useRows(openId: string | undefined) {
  const { t } = useTranslation();
  const { workingOn, base, now, threads, line, unread } = useFrameData();
  const locale = useLocale();
  const states = new Map(threads?.map((entry) => [entry.applicationId, entry]));
  const visits = useVisits(workingOn, openId);
  const rows = workingRows(workingOn, line, unread);
  const forks = useForkMarks();
  return keepTogether(rows)
    .map((application) => {
      const state = states.get(application.id);
      const until = state?.snoozedUntil;
      const snoozed = !!until && Date.parse(until) > now.getTime();
      return {
        pinned: state?.pinned ?? false,
        snoozed,
        ...(isUnread(visits, application) ? { unread: t("frame.unread") } : {}),
        ...forks(application.id),
        id: application.id,
        href: `${base}workspace/${application.id}`,
        role: application.role,
        when: snoozed
          ? snoozeEnd(new Date(until), now, locale)
          : sinceShort(application.changed, now, locale),
        company: application.company,
        menuName: t("commands.jobMenu", { role: application.role }),
        step: application.waiting ? <NextStep application={application} short /> : null,
        work: agentOn(line, application) === "works" ? <AgentStep agent="works" /> : null,
      };
    })
    .toSorted(
      (a, b) => Number(a.snoozed) - Number(b.snoozed) || Number(b.pinned) - Number(a.pinned),
    );
}

/** Settled under Working on, with each row as the search draws one that is done with. */
function useSettled() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { settled = [], now } = useFrameData();
  const [open, onOpen] = useSettledOpen();
  const forks = useForkMarks();
  return {
    title: t("frame.settled"),
    count: count(settled.length, locale),
    open,
    onOpen,
    rows: keepTogether(settled).map((application) => ({
      ...forks(application.id),
      id: application.id,
      href: hrefOf(application),
      role: application.role,
      company: application.company,
      when: sinceShort(application.changed, now, locale),
      menuName: t("commands.jobMenu", { role: application.role }),
      settled: true,
    })),
  };
}

/** The button that makes a job search. A preview page keeps none, so it draws no button. */
function useNewSearch(open: () => void) {
  const { t } = useTranslation();
  const { searches } = useFrameData();
  return searches === undefined ? undefined : { name: t("searches.new"), onOpen: open };
}

/** What Working on lists, and the rows' and the folders' menus, dialogs and notices. */
function useWorkingList(
  openId: string | undefined,
  active: string | undefined,
  current: Destination | undefined,
  settings: SettingsState["settings"],
) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { base, listFailed } = useFrameData();
  const commands = useCommands();
  const jobs = useJobActions();
  const searches = useSearchActions(settings);
  const rows = useRows(active);
  const folders = useSearchFolders(rows);
  const workingOn = {
    title: t("frame.workingOn"),
    count: count(rows.length, locale),
    empty: listFailed === true ? t("frame.readFailed") : t("frame.nothingInProgress"),
    rows,
    folders,
    newFolder: useNewSearch(() => searches.ask({ kind: "create" })),
    menu: commands.onRow,
    openId,
    drop: useRowDrop(base),
  };
  const notices = (
    <>
      {jobs.notice}
      {searches.notice}
    </>
  );
  const dialog = jobs.dialog ?? searches.dialog;
  // An application that waits in a folded folder waits all the same.
  const unfolded = folders?.map((folder) => ({ ...folder, open: true }));
  const waiting = nextWaiting(shownOrder(rows, unfolded, openId), openId);
  // The Workspace has the strip over the message box, which says why its application waits.
  const strip = current === "workspace" ? active : undefined;
  const line = { openId: active, strip, menu: commands.onRow };
  return { workingOn, waiting, line, commands, jobs, searches, notices, dialog };
}

function FrameNotices({ saves }: { readonly saves: ReactNode }) {
  const { errors, keptWorkspace, jobLink } = useFrameData();
  return (
    <>
      {saves}
      {errors && <ErrorNotice {...errors} />}
      {keptWorkspace && <KeptWorkspaceNotice {...keptWorkspace} />}
      {jobLink && <JobLinkNotice {...jobLink} />}
    </>
  );
}

interface FramedProps {
  readonly waiting: ContextType<typeof NextWaitingContext>;
  readonly commands: ReturnType<typeof useCommands>;
  /** Whether a window or a dialog is over the page. An open menu is too. */
  readonly covered: boolean;
  readonly children: ReactNode;
}

/** The page, with what the frame gives it: the next one that waits, and the sidebar's menus. */
function Framed({ covered, waiting, commands, children }: FramedProps) {
  const { menu, onRow } = commands;
  const openMenu = useCallback(
    (id: string, anchor: HTMLElement) => onRow(id, anchor, undefined),
    [onRow],
  );
  return (
    <CoveredContext value={covered || menu !== undefined}>
      <RowMenuContext value={openMenu}>
        <NextWaitingContext value={waiting}>{children}</NextWaitingContext>
      </RowMenuContext>
    </CoveredContext>
  );
}

interface AppFrameProps {
  /** The preview route, so a test can wait for the page it opened. */
  readonly screen: string;
  /** The page's place in the navigation. The set-up has none. */
  readonly current: Destination | undefined;
  /** The application open in the Workspace or beside the Applications list. */
  readonly openId?: string | undefined;
  readonly state: SettingsState;
  readonly children: ReactNode;
}

/** The shared frame, given the app's words, destinations and applications in progress. */
export function AppFrame({ screen, current, openId, state, children }: AppFrameProps) {
  const { t } = useTranslation();
  const frame = useFrameData();
  const { base, threads } = frame;
  // Under the Settings window, the window shows the notice where it can be read and dismissed.
  const covered = use(CoveredContext);
  const reporting = use(ReportContext).covers;
  const newApplication = useNewApplication(base);
  const active = isSettings(location.hash.slice(1)) ? undefined : openId;
  const { workingOn, waiting, line, commands, jobs, searches, notices, dialog } = useWorkingList(
    openId,
    active,
    current,
    state.settings,
  );
  // The page of a new application, where the card of a job from outside stands.
  const onNew = current === "workspace" && openId === undefined;
  const { pages, waits } = useSignedPages(destinations(t, frame), state.settings);
  const actions = { current: active, pages, close: commands.close, jobs, searches };
  const settled = useSettled();
  const listed = shownOrder(workingOn.rows, workingOn.folders, openId);
  useAppKeys({ base, rows: listed, openId });
  const rest = { search: useSidebarSearchWords(), undo: useUndo(), said: useCopiedId() };
  const sidebar = (onPick?: () => void) => (
    <Sidebar
      product={t("product")}
      navigation={{ name: t("frame.navigation"), items: pages, current }}
      workingOn={workingOn}
      asks={<OutsideRow here={onNew} onPick={onPick} />}
      waiting={<WaitingLine {...line} onPick={onPick} />}
      settled={settled}
      newApplication={newApplication}
      update={<UpdateLine onPick={onPick} />}
      person={<Person state={state} />}
      {...rest}
      onPick={onPick}
    />
  );
  const dock = useDock();
  const names = useSidebarNames(onNew, waits);
  const [dragging, setDragging] = useState(false);
  // Around the whole frame, since the sidebar's handles stand the tab down as the agent pane's do.
  return (
    <PaneDragContext value={{ dragging, setDragging }}>
      <RenamingContext value={threads === undefined ? undefined : jobs.renaming}>
        <Frame
          screen={screen}
          sidebar={sidebar}
          names={names}
          dock={dock}
          isToggle={isToggle}
          notice={covered ? undefined : <FrameNotices saves={notices} />}
        >
          <Framed covered={covered || reporting || !!dialog} waiting={waiting} commands={commands}>
            {children}
          </Framed>
          {dialog}
          {commands.menu === undefined ? null : <Commands menu={commands.menu} {...actions} />}
        </Frame>
      </RenamingContext>
    </PaneDragContext>
  );
}
