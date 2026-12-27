import type { Preferences } from "@applycalm/core/preferences";
import { Pencil, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useFrameData } from "../frame/frame-data.ts";
import { useLocale } from "../i18n.ts";
import { ActionLink, Fact, FactLines, Section } from "./parts.tsx";
import { salaryText } from "./salary-words.ts";

function Given({ preferences }: { readonly preferences: Preferences }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { roles, places, remote, salary } = preferences;
  const pay = salary === undefined ? undefined : salaryText(t, locale, salary);
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3">
      {roles.length === 0 ? null : (
        <Fact name={t("preferences.roles")}>
          <FactLines lines={roles} />
        </Fact>
      )}
      {places.length === 0 ? null : (
        <Fact name={t("preferences.places")}>
          <FactLines lines={places} />
        </Fact>
      )}
      {remote ? <Fact name={t("preferences.remoteWork")}>{t("preferences.remoteYes")}</Fact> : null}
      {pay === undefined ? null : <Fact name={t("preferences.salary")}>{pay}</Fact>}
    </dl>
  );
}

/** What the person looks for, once their contact facts are saved: the profile's row holds both. */
export function PreferencesSection({
  preferences,
}: {
  readonly preferences: Preferences | undefined;
}) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  const href = `${base}profile/preferences`;
  const action =
    preferences === undefined ? (
      <ActionLink href={href} icon={Plus} name={t("preferences.add")}>
        {t("preferences.add")}
      </ActionLink>
    ) : (
      <ActionLink href={href} icon={Pencil} name={t("preferences.edit")}>
        {t("profile.edit")}
      </ActionLink>
    );
  return (
    <Section title={t("preferences.title")} action={action}>
      {preferences === undefined ? (
        <p className="mt-1 text-body text-ink-muted">{t("preferences.none")}</p>
      ) : (
        <Given preferences={preferences} />
      )}
    </Section>
  );
}
