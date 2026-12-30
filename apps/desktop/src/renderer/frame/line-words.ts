// The words of the waiting line, for the sidebar and the open application.
import { useTranslation } from "react-i18next";
import { count, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useFrameData } from "./frame-data.ts";
import { aloneAtWork, type LineJobs, type LineRow, runningName } from "./line-rows.ts";
import { agentName } from "../settings/providers/provider-words.ts";
import { whenWords } from "../when-words.ts";
import type { LineRest } from "../../shared/waiting-line.ts";

/** The applications whose names the line says. */
export function useLineJobs(): LineJobs {
  const { workingOn, settled = [], unread = new Map() } = useFrameData();
  return { jobs: [...workingOn, ...settled], unread };
}

type Said = Pick<LineRow, "id" | "why" | "room" | "rests" | "after" | "place">;

export function useLineWords() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { line } = useFrameData();
  const known = useLineJobs();
  const pages = line?.pages ?? 0;
  /** The application at work, which a start of `id` stops. */
  const stopped = (id: string) => line && runningName(line, known, id);
  const placeOf = (place: number) => {
    const total = count(line?.entries.length ?? place, locale);
    return t("line.placeOf", { place: count(place, locale), total });
  };
  return {
    /** What an application waits for. */
    reason: ({ why, room, rests, after, place }: Omit<Said, "id">): string => {
      if (why === "restart") return t("line.notStarted");
      if (why === "forms" || !room) return t("line.waitsForRoom");
      if (rests !== undefined) return t("line.waitsForLimit");
      if (after !== undefined) return t("line.startsAfter", { name: isolated(after) });
      if (place === undefined) return t("line.waits");
      return placeOf(place);
    },
    /** Where the application `id` stands in the line, or nothing while it waits there alone. */
    place: (id: string): string | undefined => {
      const at = line?.entries.findIndex(({ application }) => application === id) ?? -1;
      return at === -1 || line?.entries.length === 1 ? undefined : placeOf(at + 1);
    },
    /** Whose usage limit those in the line wait for, and when the line goes on. */
    limit: ({ agent, at, told }: LineRest): string => {
      const name = agentName(t, agent);
      const { when } = whenWords(t, new Date(at), new Date(), locale);
      return told ? t("line.rests", { name, when }) : t("line.restsUnknown", { name, when });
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
      if (!room || !line || aloneAtWork(line) === undefined) return undefined;
      const name = stopped(id);
      return name === undefined
        ? t("line.stopsOther")
        : t("line.stopsNamed", { name: isolated(name) });
    },
  };
}
