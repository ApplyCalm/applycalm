// What a row of the waiting line says, in the desktop's own words (renderer/frame/line-words.ts).
import type { TFunction } from "i18next";
import Clock from "lucide-react-native/icons/clock";
import { isolated } from "../isolated.ts";
import type { Mark } from "../parts/Marked.tsx";
import type { LineRow } from "./line-rows.ts";

export const WAITS: Mark = { icon: Clock, tone: "inkMuted" };

/** What an application waits for. */
export function reasonOf(t: TFunction, { says }: Pick<LineRow, "says">): string {
  if (says.kind === "notStarted") return t("line.notStarted");
  if (says.kind === "waitsForRoom") return t("line.waitsForRoom");
  if (says.kind === "waitsForLimit") return t("line.waitsForLimit");
  if (says.kind === "startsAfter") return t("line.startsAfter", { name: isolated(says.name) });
  if (says.kind === "place")
    return t("line.placeOf", { place: String(says.place), total: String(says.total) });
  return t("line.waits");
}

/** What Start now does to the application at work, or nothing while none is. */
export function stopsOf(t: TFunction, { stops }: Pick<LineRow, "stops">): string | undefined {
  if (stops === undefined) return undefined;
  return stops.name === undefined
    ? t("line.stopsOther")
    : t("line.stopsNamed", { name: isolated(stops.name) });
}
