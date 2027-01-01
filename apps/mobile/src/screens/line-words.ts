// What a row of the waiting line says, in the desktop's own words (renderer/frame/line-words.ts).
import type { TFunction } from "i18next";
import { isolated } from "../isolated.ts";
import type { LineRow } from "@applycalm/core/phone-side/line-rows";

/** What an application waits for. */
export function reasonOf(t: TFunction, { says }: Pick<LineRow, "says">): string {
  if (says.kind === "notStarted") return t("line.notStarted");
  if (says.kind === "waitsForRoom") return t("line.waitsForRoom");
  if (says.kind === "waitsForLimit") return t("line.waitsForLimit");
  // The desktop leaves out on which computer, which the person at a phone has to hear.
  if (says.kind === "waitsForSignIn") return t("needs.waitsForSignIn");
  if (says.kind === "waitsForSite")
    return says.name === undefined
      ? t("line.waitsForSiteOther")
      : t("line.waitsForSite", { name: isolated(says.name) });
  if (says.kind === "startsAfter") return t("line.startsAfter", { name: isolated(says.name) });
  if (says.kind === "next") return t("line.next");
  if (says.kind === "place")
    return t("line.placeOf", { place: String(says.place), total: String(says.total) });
  return t("line.waits");
}

/** The words of the button that starts it, at once or first in the line. */
export const startOf = (t: TFunction, starts: LineRow["starts"]): string => {
  if (starts === "front") return t("line.toFront");
  return starts === "next" ? t("line.startNext") : t("line.start");
};
