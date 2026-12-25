// Why a tailored CV can't go back to the application its copy came from, in the app's words.
import type { TFunction } from "i18next";
import type { BringBack } from "./fork-item.ts";

type Refusal = NonNullable<BringBack["refused"]>;

export function whyNot(t: TFunction, reason: Refusal, name: string): string {
  const words: Record<Refusal, string> = {
    sent: t("fork.refusedSent", { name }),
    maybeSent: t("fork.refusedMaybe", { name }),
    archived: t("fork.refusedArchived", { name }),
    closed: t("fork.refusedClosed", { name }),
    working: t("fork.refusedWorking", { name }),
    form: t("fork.refusedForm", { name }),
  };
  return words[reason];
}
