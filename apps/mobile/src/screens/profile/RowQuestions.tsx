// The questions a form of My profile asks: before a removal, and before an entry leaves the CVs that
// show it. Each names what goes and the CVs that change.
import type { Named } from "@applycalm/core/phone-link/profile";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard } from "react-native";
import { isolated, joined } from "../../isolated.ts";
import { Button } from "../../parts/Button.tsx";
import { Question } from "../../parts/Question.tsx";
import type { FormOf, Removal } from "../../profile/forms.ts";
import { useLanguage } from "../../theme/look.tsx";

function removeWords(t: TFunction, kind: FormOf["kind"]): string {
  if (kind === "job") return t("profile.removeJob");
  if (kind === "study") return t("profile.removeStudy");
  return kind === "certification" ? t("profile.removeCertification") : t("profile.removeEntry");
}

const namesOf = (named: readonly Named[]) => named.map(({ name }) => name);

interface RemoveRowProps {
  readonly kind: FormOf["kind"];
  readonly removal: Removal;
  readonly off: boolean;
  readonly onRemove: () => void;
}

/** The way to remove the row, which says first what goes with it and which CVs lose it. */
export function RemoveRow({ kind, removal, off, onRemove }: RemoveRowProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [asking, setAsking] = useState(false);
  const { name, company, entries, cvs } = removal;
  const label = removeWords(t, kind);
  const help = [
    ...(entries.length === 0
      ? []
      : [t("profile.removeEntries", { names: joined(namesOf(entries), language) })]),
    cvs.length === 0
      ? t("profile.removeNoCvs")
      : t("profile.removeCvs", { names: joined(namesOf(cvs), language) }),
    t("profile.removeFinal"),
  ];
  return (
    <>
      <Button
        kind="danger"
        label={label}
        disabled={off}
        onPress={() => {
          Keyboard.dismiss();
          setAsking(true);
        }}
      />
      {/* A press that can't be sent is not offered, as when the computer goes away meanwhile. */}
      {asking && !off ? (
        <Question
          danger
          title={
            company === undefined
              ? t("cvs.removeAsk", { name: isolated(name) })
              : t("profile.removeJobAsk", { role: isolated(name), company: isolated(company) })
          }
          help={help.join("\n\n")}
          yes={t("cvs.removeNow")}
          onYes={() => {
            setAsking(false);
            onRemove();
          }}
          onNo={() => setAsking(false)}
        />
      ) : null}
    </>
  );
}

interface KeepOutProps {
  /** The entry's name on the form. */
  readonly name: string;
  readonly cvs: readonly Named[];
  readonly onYes: () => void;
  readonly onNo: () => void;
}

/** Asks before a save that takes an entry out of the CVs that show it. */
export function KeepOut({ name, cvs, onYes, onNo }: KeepOutProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const names = joined(namesOf(cvs), language);
  return (
    <Question
      title={t("profile.keepOutAsk", { name: isolated(name) })}
      help={`${t("profile.keepOutCvs", { names })}\n\n${t("profile.keepOutFinal")}`}
      yes={t("profile.keepOut")}
      {...{ onYes, onNo }}
    />
  );
}
