// How the feed names another application of the person's: one the agent looked at, or suggested
// (ARCHITECTURE §3.6).
import type { TFunction } from "i18next";
import type { LookedApplication } from "../../shared/looked-at.ts";
import { isolated } from "../format.ts";
import type { Looks } from "./live-looks.ts";

type Named = Pick<LookedApplication, "company" | "role">;

/** Whether none of the looks of a line came upon an application. */
export const foundNone = ({ read, found, gone }: Looks): boolean =>
  read.length === 0 && found.length === 0 && gone.length === 0;

/** An application by its role and company, or the one of them it has. */
export function applicationName(t: TFunction, { company, role }: Named): string {
  if (company === null) return role === null ? t("feed.lookedNoName") : isolated(role);
  if (role === null) return isolated(company);
  return t("feed.lookedName", { role: isolated(role), company: isolated(company) });
}
