// The contact facts and what the person looks for, each in a card with the way to its form.
import type { PhoneProfile } from "@applycalm/core/phone-link/profile";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { AddRow } from "../../parts/AddRow.tsx";
import { Card } from "../../parts/Card.tsx";
import { Fact } from "../../parts/Fact.tsx";
import { LinkRow } from "../../parts/LinkRow.tsx";
import { Words } from "../../parts/Words.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { salaryWords } from "./profile-words.ts";
import type { Opens } from "./opens.ts";

interface LinesProps {
  readonly name: string;
  readonly lines: readonly (string | undefined)[];
  /** Read from left to right in every language, as an address and a number are. */
  readonly address?: boolean;
}

/** A fact with a line for each thing it holds, or nothing while it holds none. */
function Lines({ name, lines, address = false }: LinesProps) {
  const given = lines.flatMap((line) => (line === undefined || line === "" ? [] : [line]));
  return (
    <Fact name={name}>
      {given.map((line, at) => (
        // A person may write one line twice, so its place keeps each key apart.
        <Words key={`${at} ${line}`} selectable address={address}>
          {line}
        </Words>
      ))}
    </Fact>
  );
}

const some = (props: LinesProps) =>
  props.lines.some((line) => line !== undefined && line !== "") ? (
    <Lines key={props.name} {...props} />
  ) : null;

/** What a card says while it holds nothing yet. */
export function None({ children }: { readonly children: string }) {
  return (
    <View style={{ padding: SPACE.l }}>
      <Words tone="inkMuted">{children}</Words>
    </View>
  );
}

interface ContactProps extends Opens {
  readonly contact: PhoneProfile["contact"] | undefined;
}

export function Contact({ contact, opens }: ContactProps) {
  const { t } = useTranslation();
  const edit = () => opens({ kind: "contact" });
  if (contact === undefined)
    return (
      <Card title={t("profile.contact")}>
        <None>{t("profile.noContact")}</None>
        <AddRow label={t("profile.addContact")} onPress={edit} />
      </Card>
    );
  const { name, headline, email, phone, place, notice, links, rightToWork, languages } = contact;
  return (
    <Card title={t("profile.contact")}>
      <Fact name={t("profile.fullName")}>
        <Words weight="strong" selectable>
          {name}
        </Words>
      </Fact>
      {some({ name: t("profile.headline"), lines: [headline] })}
      {some({ name: t("profile.email"), lines: [email], address: true })}
      {some({ name: t("profile.phone"), lines: [phone], address: true })}
      {some({ name: t("profile.place"), lines: [place] })}
      {some({ name: t("profile.notice"), lines: [notice] })}
      {some({ name: t("profile.links"), lines: links, address: true })}
      {some({ name: t("profile.rightToWork"), lines: rightToWork })}
      {some({ name: t("profile.languages"), lines: languages })}
      <LinkRow label={t("profile.editContact")} onPress={edit} />
    </Card>
  );
}

/** What the person looks for, once their contact facts are saved: the computer keeps both together. */
export function Wishes({ contact, preferences, opens }: PhoneProfile & Opens) {
  const { t } = useTranslation();
  const language = useLanguage();
  const edit = () => opens({ kind: "preferences" });
  if (contact === undefined)
    return (
      <Card title={t("profile.preferences")}>
        <None>{t("profile.contactFirst")}</None>
      </Card>
    );
  if (preferences === undefined)
    return (
      <Card title={t("profile.preferences")}>
        <None>{t("profile.noPreferences")}</None>
        <AddRow label={t("profile.addPreferences")} onPress={edit} />
      </Card>
    );
  const { roles, places, remote, salary } = preferences;
  return (
    <Card title={t("profile.preferences")}>
      {some({ name: t("profile.roles"), lines: roles })}
      {some({ name: t("profile.places"), lines: places })}
      {remote ? some({ name: t("profile.remoteWork"), lines: [t("profile.yes")] }) : null}
      {some({
        name: t("profile.salary"),
        lines: [salary && salaryWords(t, salary, language)],
      })}
      <LinkRow label={t("profile.editPreferences")} onPress={edit} />
    </Card>
  );
}
