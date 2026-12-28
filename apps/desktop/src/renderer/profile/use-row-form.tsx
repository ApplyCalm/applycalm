// A form of My profile that names what it was opened on. A save over a newer one keeps what the person
// typed and lets them choose (DESIGN.md, My profile).
import type { Fields, Read } from "@applycalm/core/profile-forms";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Marked } from "../../shared/profile.ts";
import { Elsewhere, type ElsewhereWords } from "../Elsewhere.tsx";
import { useLocale } from "../i18n.ts";
import { type FormOf, markOf, newlySaid, saysOf, type ShownProfile } from "./says.ts";
import { type Save, type Submit, useSubmit } from "./use-submit.tsx";

/** The profile a refused save found, and which save that was. */
export interface Found {
  readonly profile: ShownProfile;
  readonly save: number;
}

/** What a form was opened on, and what became of it. */
export interface Opened {
  readonly of: FormOf;
  readonly profile: ShownProfile;
  readonly there?: Found | undefined;
  /** Opens the form anew on the newer one. */
  readonly onTake: () => void;
  /** Leaves for My profile. */
  readonly onLeave: () => void;
}

const cardWords = (t: TFunction, { kind }: FormOf): ElsewhereWords => ({
  title: t("profile.clash.title"),
  help: t("cvs.clash.help"),
  now: t("cvs.clash.now"),
  elsewhere: t("profile.clash.elsewhere"),
  none: t("cvs.clash.none"),
  take: t("profile.clash.take"),
  takeHelp: t("profile.clash.takeHelp"),
  over: t("cvs.clash.over"),
  goneTitle: kind === "newEntry" ? t("profile.clash.goneJob") : t("profile.clash.goneTitle"),
  goneHelp: t("cvs.clash.goneHelp"),
  leave: t("profile.clash.leave"),
});

const named = <I, K extends string>(
  read: Read<I, K>,
  mark: string | undefined,
): Read<Marked<I>, K> =>
  "problems" in read ? read : { input: { ...read.input, ...(mark === undefined ? {} : { mark }) } };

interface RowForm<I, K extends string> extends Submit<Marked<I>, K> {
  /** The card a refused save shows, or null. */
  readonly clash: ReactNode;
}

/** As `useSubmit`, for a form of My profile. */
export function useRowForm<I, K extends string>(
  read: (get: Fields) => Read<I, K>,
  save: Save<Marked<I>>,
  opened: Opened,
  holds?: (input: Marked<I>) => boolean,
): RowForm<I, K> {
  const { t } = useTranslation();
  const locale = useLocale();
  const { of, profile, there, onTake, onLeave } = opened;
  const submit = useSubmit<Marked<I>, K>(
    (get) => named(read(get), markOf(of, profile)),
    save,
    holds,
  );
  const words = { t, locale };
  const clash =
    there === undefined ? null : (
      <Elsewhere
        part="profile-clash"
        save={there.save}
        words={cardWords(t, of)}
        said={newlySaid(saysOf(words, of, profile), saysOf(words, of, there.profile))}
        {...{ onTake, onLeave }}
        onOver={(form) => submit.saveAs(form, (get) => named(read(get), markOf(of, there.profile)))}
      />
    );
  return { ...submit, clash };
}
