// The folders of Working on, in the app's words (DESIGN.md, The frame).
import { type Folder, Icon } from "@applycalm/ui";
import { LoaderCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { atWorkNow } from "../applications/live-record.ts";
import { newInSearch } from "../applications/search-route.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { Listed } from "../preview/model.ts";
import { statusMark, statusWord } from "../workspace/words.ts";
import type { SavedSearch } from "../../shared/searches.ts";
import { lookHash } from "../find/find-route.ts";
import { useFrameData } from "./frame-data.ts";
import { FolderLook } from "./FolderLook.tsx";
import { listLine } from "./look-sign.ts";
import { useFoldedSearches } from "./pane-store.ts";
import { searchMenuId } from "./SearchActions.tsx";
import { NO_SEARCH, searchFolders } from "./search-groups.ts";

interface Row {
  readonly id: string;
  readonly pinned: boolean;
  readonly snoozed: boolean;
}

/**
 * What the applications of a folded folder ask of the person, the most pressing one alone, or else
 * that the agent works on one of them.
 */
function Waiting({ applications }: { readonly applications: readonly Listed[] }) {
  const { t } = useTranslation();
  const { line } = useFrameData();
  const asks = applications.filter(({ waiting }) => waiting !== undefined);
  const first = asks.find(({ status }) => status === "needsYou") ?? asks[0];
  if (first === undefined)
    return atWorkNow(line, applications) === undefined ? null : (
      <span data-agent="works" title={t("frame.signs.agentWorks")} className="flex">
        <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
        <span className="sr-only">{t("frame.signs.agentWorks")}</span>
      </span>
    );
  const mark = statusMark(first.status);
  return (
    <>
      <Icon icon={mark.icon} className={mark.tone} />
      <span className="sr-only">{statusWord(t, first.status)}</span>
    </>
  );
}

/** Where the line of an empty folder leads: to the list of its search, once a page was read. */
const listHref = (search: SavedSearch | undefined): string | undefined =>
  search?.look?.lookedAt ? lookHash(search.id) : undefined;

/** A folder for each job search and one for the rest, or undefined while the person has no search. */
export function useSearchFolders<R extends Row>(rows: readonly R[]): Folder<R>[] | undefined {
  const { t } = useTranslation();
  const locale = useLocale();
  const { searches, threads, workingOn } = useFrameData();
  const { folded, fold } = useFoldedSearches();
  return searchFolders(rows, searches, threads)?.map(({ search, rows: held }) => {
    const id = search?.id ?? NO_SEARCH;
    const ids = new Set(held.map((row) => row.id));
    return {
      id,
      name: search?.name ?? t("searches.none"),
      count: count(held.length, locale),
      rows: held,
      open: !folded.has(id),
      onOpen: (open) => fold(id, open),
      empty: listLine(t, locale, search?.look ?? null) ?? t("frame.nothingInProgress"),
      emptyHref: listHref(search),
      doing: search && <FolderLook search={search} />,
      waiting: <Waiting applications={workingOn.filter((job) => ids.has(job.id))} />,
      actions:
        search === undefined
          ? undefined
          : {
              newName: t("searches.newIn", { name: search.name }),
              onNew: () => {
                location.hash = newInSearch(search.id);
              },
              menuName: t("searches.actions", { name: search.name }),
              menuId: searchMenuId(search.id),
            },
    };
  });
}
