// The words of the waiting line, for the sidebar and the open application.
import { useTranslation } from "react-i18next";
import { isolated } from "../format.ts";
import { useFrameData } from "./frame-data.ts";
import { type LineJobs, type LineRow, runningName } from "./line-rows.ts";

/** The applications whose names the line says. */
export function useLineJobs(): LineJobs {
  const { workingOn, settled = [], unread = new Map() } = useFrameData();
  return { jobs: [...workingOn, ...settled], unread };
}

export function useLineWords() {
  const { t } = useTranslation();
  const { line } = useFrameData();
  const known = useLineJobs();
  return {
    /** What an application waits for. */
    reason: ({ why, after }: Pick<LineRow, "why" | "after">): string => {
      if (why === "restart") return t("line.waitsForYou");
      if (why === "forms") return t("line.waitsForForm");
      return after === undefined ? t("line.waits") : t("line.waitsFor", { name: isolated(after) });
    },
    /** What Start now does, or why it is off. */
    startHint: (room: boolean): string => {
      if (!room) return t("line.noRoom");
      const name = line && runningName(line, known);
      return name === undefined ? t("line.start") : t("line.startStops", { name: isolated(name) });
    },
  };
}
