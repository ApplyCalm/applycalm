import type { TFunction } from "i18next";
import type { SetupAdded } from "../../../shared/setup-calls.ts";

/** Why an account was not added: what main says of its folder or its values, or a failed save. */
export type AddRefusal = Exclude<SetupAdded["kind"], "added">;
export type AddProblem = AddRefusal | "failed";

/** The account's id once it is added, or what stopped it. */
export type AddOutcome = { readonly added: string } | AddRefusal;

export function problemWords(t: TFunction, problem: AddProblem): string {
  return {
    noFolder: t("settings.providers.noFolder"),
    noAccess: t("settings.providers.homeNoAccess"),
    shared: t("settings.providers.homeShared"),
    inData: t("settings.providers.homeInData"),
    noEncryption: t("settings.providers.own.noEncryption"),
    failed: t("settings.providers.addFailed"),
  }[problem];
}
