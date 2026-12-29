// What the person can do with a job search, from its folder's menu in the sidebar, as T3 Code's
// project menu (T3_FEATURES §1), and the dialogs that make, rename and remove one.
import { Button, ConfirmDialog, Dialog, TextField } from "@applycalm/ui";
import {
  ArrowDown,
  ArrowUp,
  Bot,
  BriefcaseBusiness,
  PenLine,
  SearchCheck,
  SquarePen,
  Trash2,
} from "lucide-react";
import { type SubmitEvent, use, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { SEARCH_NAME_MAX, type SavedSearch } from "../../shared/searches.ts";
import type { Settings } from "../../shared/settings.ts";
import { newInSearch, searchHref } from "../applications/search-route.ts";
import { lookHash } from "../find/find-route.ts";
import { count, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { Command } from "./Commands.tsx";
import { CommandDismissed } from "./covered.ts";
import { useFrameData } from "./frame-data.ts";
import { returnToRow } from "./JobActions.tsx";
import { SaveNotice } from "./SaveNotice.tsx";
import { dropPick } from "../workspace/picked-here.ts";
import { SearchAgentDialog } from "./SearchAgentDialog.tsx";
import { movedBefore } from "./search-groups.ts";

/** What tells a job search's menu from an application's, whose id is its number alone. */
const MENU = "search-";
export const searchMenuId = (id: string): string => MENU + id;

interface Named {
  readonly search: SavedSearch;
  readonly anchor: HTMLElement;
}
/** The search to remove, with all its question says, so it needs no list of the sidebar's. */
interface Removes {
  readonly search: Pick<SavedSearch, "id" | "name"> & { readonly jobs: number };
  readonly anchor: HTMLElement;
}
type Asked =
  | { readonly kind: "create" }
  | ({ readonly kind: "remove" } & Removes)
  | ({ readonly kind: "rename" | "agent" } & Named);

/** Waits for a change of the job search `name`, and names it in the notice when it fails. */
export function useSaveSearch() {
  const { searchFailure } = useFrameData();
  return async (name: string, operation: Promise<unknown>) => {
    try {
      await operation;
    } catch (error) {
      if (!searchFailure) throw error;
      console.error(error);
      searchFailure.setName(name);
    }
  };
}

interface NameDialogProps {
  /** The search to rename, or undefined for a new one. */
  readonly search: SavedSearch | undefined;
  /** What takes the focus after, or undefined for what had it before. */
  readonly anchor: HTMLElement | undefined;
  readonly onClose: (event?: Event) => void;
}

/** Asks for a job search's name. A save that fails says so here and keeps the words. */
function NameDialog({ search, anchor, onClose }: NameDialogProps) {
  const { t } = useTranslation();
  const form = useId();
  const [name, setName] = useState(search?.name ?? "");
  const [state, setState] = useState<"saving" | "failed">();
  const trimmed = name.trim();
  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (trimmed === "" || state === "saving") return;
    setState("saving");
    try {
      if (search === undefined) await window.applycalm.addSearch(trimmed);
      else await window.applycalm.renameSearch({ search: search.id, name: trimmed });
      onClose();
    } catch (error) {
      console.error(error);
      setState("failed");
    }
  };
  const failed = search
    ? t("searches.failed", { name: isolated(search.name) })
    : t("searches.createFailed");
  return (
    <Dialog
      open
      narrow
      {...(anchor ? { focusAfter: { current: anchor } } : {})}
      onClose={onClose}
      title={search ? t("searches.renameTitle") : t("searches.new")}
      description={search ? t("searches.renameIntro") : t("searches.intro")}
      footer={
        <>
          <Button onClick={(event) => onClose(event.nativeEvent)}>{t("commands.cancel")}</Button>
          <Button
            type="submit"
            form={form}
            kind="main"
            disabled={trimmed === "" || state === "saving"}
          >
            {search ? t("searches.save") : t("searches.create")}
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={(event) => void submit(event)}>
        <TextField
          label={t("searches.name")}
          defaultValue={name}
          description={t("searches.nameHelp")}
          error={state === "failed" ? failed : undefined}
          maxLength={SEARCH_NAME_MAX}
          onChange={setName}
        />
      </form>
    </Dialog>
  );
}

function RemoveDialog({
  asked,
  onClose,
}: {
  readonly asked: Removes;
  readonly onClose: (event?: Event) => void;
}) {
  const { t } = useTranslation();
  const save = useSaveSearch();
  const { search, anchor } = asked;
  const locale = useLocale();
  return (
    <ConfirmDialog
      open
      finalFocus={() => returnToRow(anchor)}
      title={t("searches.removeTitle")}
      confirm={t("searches.removeYes")}
      cancel={t("commands.cancel")}
      onOpenChange={(open, event) => {
        if (!open) onClose(event);
      }}
      onConfirm={(event) => {
        onClose(event);
        // An id can come back with another search, so a pick goes with its own.
        const removing = window.applycalm.removeSearch(search.id).then(() => dropPick(search.id));
        void save(search.name, removing);
      }}
    >
      <p className="font-medium wrap-anywhere">
        <bdi>{search.name}</bdi>
      </p>
      <p>{t("searches.removeReason")}</p>
      {search.jobs === 0 ? null : (
        <p>{t("searches.removeJobs", { count: search.jobs, n: count(search.jobs, locale) })}</p>
      )}
    </ConfirmDialog>
  );
}

interface AskedDialogProps {
  readonly asked: Asked;
  readonly settings: Settings;
  readonly onClose: (event?: Event) => void;
}

function AskedDialog({ asked, settings, onClose }: AskedDialogProps) {
  const { searches } = useFrameData();
  if (asked.kind === "create")
    return <NameDialog search={undefined} anchor={undefined} onClose={onClose} />;
  if (asked.kind === "remove") return <RemoveDialog asked={asked} onClose={onClose} />;
  const { search, anchor } = asked;
  if (asked.kind === "rename")
    return <NameDialog search={search} anchor={anchor} onClose={onClose} />;
  // A pick shows once it is kept, so the dialog follows the list and not the row it opened from.
  const now = searches?.find(({ id }) => id === search.id) ?? search;
  return <SearchAgentDialog search={now} settings={settings} anchor={anchor} onClose={onClose} />;
}

/** The question a job search's menu or the new-search button opened, and the notice of a failure. */
export function useSearchActions(settings: Settings) {
  const { t } = useTranslation();
  const { searchFailure } = useFrameData();
  const [asked, ask] = useState<Asked>();
  const save = useSaveSearch();
  const dismissed = use(CommandDismissed);
  useEffect(() => {
    if (!asked) return undefined;
    const moved = () => ask(undefined);
    addEventListener("hashchange", moved);
    return () => removeEventListener("hashchange", moved);
  }, [asked]);
  const close = (event?: Event) => {
    if (event) dismissed?.(event);
    ask(undefined);
  };
  const dialog =
    asked === undefined ? null : <AskedDialog asked={asked} settings={settings} onClose={close} />;
  const notice =
    searchFailure?.name === undefined ? null : (
      <SaveNotice onDismiss={() => searchFailure.setName(undefined)}>
        {t("searches.failed", { name: isolated(searchFailure.name) })}
      </SaveNotice>
    );
  return { ask, dialog, save, notice };
}

export type SearchActions = Pick<ReturnType<typeof useSearchActions>, "ask" | "save">;

const visit = (href: string) => () => {
  location.hash = href;
};

/** The menu of a job search's folder, or undefined when `row` is not one. */
export function useSearchGroup(
  row: { readonly id: string; readonly anchor: HTMLElement } | undefined,
  { ask, save }: SearchActions,
): { readonly label: string; readonly items: readonly Command[] } | undefined {
  const { t } = useTranslation();
  const { searches = [] } = useFrameData();
  if (!row?.id.startsWith(MENU)) return undefined;
  const search = searches.find(({ id }) => row.id === searchMenuId(id));
  if (search === undefined) return { label: t("searches.label"), items: [] };
  const { id, name, look } = search;
  const { anchor } = row;
  const list = { label: t("searches.list"), icon: SearchCheck, run: visit(lookHash(id)) };
  const step = (way: "up" | "down"): Command[] => {
    const to = movedBefore(searches, id, way);
    if (to === undefined) return [];
    return [
      {
        label: way === "up" ? t("searches.moveUp") : t("searches.moveDown"),
        icon: way === "up" ? ArrowUp : ArrowDown,
        keepRow: true,
        run: () => void save(name, window.applycalm.moveSearch({ search: id, ...to })),
      },
    ];
  };
  return {
    label: name,
    items: [
      ...(look === null ? [] : [list]),
      { label: t("start.newApplication"), icon: SquarePen, run: visit(newInSearch(id)) },
      { label: t("searches.show"), icon: BriefcaseBusiness, run: visit(searchHref(id)) },
      {
        label: t("searches.rename"),
        icon: PenLine,
        run: () => ask({ kind: "rename", search, anchor }),
      },
      {
        label: t("searches.agent"),
        icon: Bot,
        run: () => ask({ kind: "agent", search, anchor }),
      },
      ...step("up"),
      ...step("down"),
      {
        label: t("searches.remove"),
        icon: Trash2,
        danger: true,
        run: () => {
          ask({ kind: "remove", search: { id, name, jobs: look?.jobs ?? 0 }, anchor });
        },
      },
    ],
  };
}
