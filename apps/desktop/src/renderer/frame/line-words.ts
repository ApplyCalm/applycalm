// The words of the waiting line, for the sidebar and the open application.
import { useTranslation } from "react-i18next";
import { count, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useFrameData } from "./frame-data.ts";
import { type LineJobs, type LineRow, runningName } from "./line-rows.ts";

/** The applications whose names the line says. */
export function useLineJobs(): LineJobs {
  const { workingOn, settled = [], unread = new Map() } = useFrameData();
  return { jobs: [...workingOn, ...settled], unread };
}

type Said = Pick<LineRow, "id" | "why" | "room" | "after" | "place">;

export function useLineWords() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { line } = useFrameData();
  const known = useLineJobs();
  const pages = line?.pages ?? 0;
  /** The application at work, which a start of `id` stops. */
  const stopped = (id: string) => line && runningName(line, known, id);
  return {
    /** What an application waits for. */
    reason: ({ why, room, after, place }: Omit<Said, "id">): string => {
      if (why === "restart") return t("line.notStarted");
      if (why === "forms" || !room) return t("line.waitsForRoom");
      if (after !== undefined) return t("line.startsAfter", { name: isolated(after) });
      if (place === undefined) return t("line.waits");
      const total = count(line?.entries.length ?? place, locale);
      return t("line.placeOf", { place: count(place, locale), total });
    },
    /** Why there is no room, with what makes some. */
    noRoom: t("line.noRoom", { count: pages, pages: count(pages, locale) }),
    /** What Start now does, or why it is off. */
    startHint: ({ id, room }: Said): string => {
      if (!room) return t("line.waitsForRoom");
      const name = stopped(id);
      return name === undefined ? t("line.start") : t("line.startStops", { name: isolated(name) });
    },
    /** What a start now does to the application at work, or nothing while none is. */
    stops: ({ id, room }: Said): string | undefined => {
      if (!room || !line || line.running === null) return undefined;
      const name = stopped(id);
      return name === undefined
        ? t("line.stopsOther")
        : t("line.stopsNamed", { name: isolated(name) });
    },
  };
}
