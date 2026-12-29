// The sidebar's search in the person's words, from the frame's data (Question 117).
import type { SidebarSearch } from "@applycalm/ui";
import { useTranslation } from "react-i18next";
import { SEARCH_QUERY_MAX } from "../../shared/threads.ts";
import { FollowUpMark } from "../applications/FollowUpMark.tsx";
import { followUpDue } from "../applications/follow-up-days.ts";
import { hrefOf, listedOf, settled, settledIn } from "../applications/live-record.ts";
import { sinceShort } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useForkMarks } from "./fork-marks.ts";
import { useFrameData } from "./frame-data.ts";

/** The search the sidebar draws, or none on a preview page, whose frame has no search. */
export function useSidebarSearchWords(): SidebarSearch | undefined {
  const { t } = useTranslation();
  const locale = useLocale();
  const { search, threads = [] } = useFrameData();
  const found = search?.found;
  const applications = found?.rows.map((row) => listedOf(row, t("start.newApplication")));
  const forks = useForkMarks(applications);
  if (search === undefined) return undefined;
  const settledIds = settledIn(threads);
  const rows =
    found &&
    applications?.map((application) => {
      return {
        id: application.id,
        href: hrefOf(application),
        role: application.role,
        menuName: t("commands.jobMenu", { role: application.role }),
        when: sinceShort(application.changed, found.now, locale),
        company: application.company,
        ...forks(application.id),
        settled: settled(application) || settledIds.has(application.id),
        ...(followUpDue(application, found.now) ? { step: <FollowUpMark /> } : {}),
      };
    });
  return {
    label: t("frame.searchLabel"),
    placeholder: t("frame.search"),
    clear: t("frame.clearSearch"),
    query: search.query,
    maxLength: SEARCH_QUERY_MAX,
    onQuery: search.onQuery,
    results: {
      name: t("frame.searchResults"),
      rows,
      searching: search.searching ? t("applications.searching") : undefined,
      failed: search.failed ? t("applications.searchFailed") : undefined,
      empty: t("applications.noMatch"),
    },
  };
}
