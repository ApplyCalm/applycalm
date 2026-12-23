// The folders of Working on, in the app's words (DESIGN.md, The frame).
import { type Folder, Icon } from "@applycalm/ui";
import { useTranslation } from "react-i18next";
import { newInSearch } from "../applications/search-route.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { Listed } from "../preview/model.ts";
import { statusMark, statusWord } from "../workspace/words.ts";
import { useFrameData } from "./frame-data.ts";
import { useFoldedSearches } from "./pane-store.ts";
import { searchMenuId } from "./SearchActions.tsx";
import { NO_SEARCH, searchFolders } from "./search-groups.ts";

interface Row {
  readonly id: string;
  readonly pinned: boolean;
  readonly snoozed: boolean;
}

const needsYou = ({ status, waiting }: Listed) => status === "needsYou" || waiting === "helper";

/** What the applications of a folded folder ask of the person, the most pressing one alone. */
function Waiting({ applications }: { readonly applications: readonly Listed[] }) {
  const { t } = useTranslation();
  const asks = applications.filter((application) => application.waiting !== undefined);
  const first = asks.find(needsYou) ?? asks[0];
  if (first === undefined) return null;
  const status = needsYou(first) ? "needsYou" : first.status;
  const mark = statusMark(status);
  return (
    <>
      <Icon icon={mark.icon} className={mark.tone} />
      <span className="sr-only">{statusWord(t, status)}</span>
    </>
  );
}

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
      empty: t("frame.nothingInProgress"),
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
