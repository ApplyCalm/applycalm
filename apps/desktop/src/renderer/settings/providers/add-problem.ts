import type { TFunction } from "i18next";
import type { SetupAdded } from "../../../shared/setup-calls.ts";
import { PLACE_MAX } from "../../../shared/tool-setup.ts";
import { count, type Locale } from "../../format.ts";

/** Why an account was not added: what main says of its folder or its values, or a failed save. */
export type AddRefusal = Exclude<SetupAdded["kind"], "added">;
/** What stands under the form, as nothing in its fields is wrong. */
type FormProblem = "failed" | "noWindow";
export type AddProblem = AddRefusal | FormProblem;

export const isOfForm = (problem: AddProblem): problem is FormProblem =>
  problem === "failed" || problem === "noWindow";

/** The account's id once it is added, or what stopped it. */
export type AddOutcome = { readonly added: string } | AddRefusal;

export function problemWords(t: TFunction, problem: AddProblem, locale: Locale): string {
  return {
    noFolder: t("settings.providers.noFolder"),
    noAccess: t("settings.providers.homeNoAccess"),
    shared: t("settings.providers.homeShared"),
    inData: t("settings.providers.homeInData"),
    tooLong: t("settings.providers.placeTooLong", { max: count(PLACE_MAX, locale) }),
    noEncryption: t("settings.providers.own.noEncryption"),
    failed: t("settings.providers.addFailed"),
    noWindow: t("settings.providers.browseFailed"),
  }[problem];
}
