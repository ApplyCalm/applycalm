import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { TFunction } from "i18next";
import Plus from "lucide-react-native/icons/plus";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import { joined } from "../../isolated.ts";
import {
  type CvDraft,
  type CvForm,
  shownEntries,
  skillsOf,
  TEMPLATES,
  theirSkills,
  typing,
} from "../../jobs/cv-draft.ts";
import type { Language } from "../../languages.ts";
import { nameOfLanguage } from "../../language-names.ts";
import { Card } from "../../parts/Card.tsx";
import { Icon } from "../../parts/Icon.tsx";
import { LinkRow } from "../../parts/LinkRow.tsx";
import { Option } from "../../parts/Option.tsx";
import { Outside } from "../../parts/Outside.tsx";
import { Said } from "../../parts/Said.tsx";
import { Words } from "../../parts/Words.tsx";
import type { Screens } from "../../screens.ts";
import { useColours, useLanguage } from "../../theme/look.tsx";
import { SPACE, TOUCH } from "../../theme/tokens.ts";
import { OrderCard } from "./OrderCard.tsx";
import { Theirs } from "./TextPart.tsx";

export interface PartProps {
  readonly draft: CvDraft;
  readonly write: (draft: CvDraft) => void;
  readonly off: boolean;
}

const useOpens = () => useNavigation<NativeStackNavigationProp<Screens>>();

/** The names of `ids` as one line, for what the computer has of a list. */
const namesOf = (draft: CvDraft, form: Partial<CvForm>, language: Language): string =>
  joined(
    shownEntries({ base: draft.base, form: { ...draft.form, ...form } }).map(({ name }) => name),
    language,
  );

/** The language of the CV, which opens the list of all of them. */
export function LanguagePart({ draft, off }: PartProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const navigation = useOpens();
  const { form, theirs, base } = draft;
  const called = (code: string) => nameOfLanguage(code, language) ?? code;
  return (
    <>
      <Card title={t("cvs.language")} note={t("cvs.languageHint")}>
        <LinkRow
          label={called(form.language)}
          hint={t("cvs.languageHint")}
          disabled={off}
          onPress={() => navigation.navigate("cvLanguage", { id: base.id })}
        />
      </Card>
      {theirs.language === undefined ? null : <Theirs text={called(theirs.language)} />}
    </>
  );
}

type Look = { readonly label: string; readonly note: string };
const looks = (t: TFunction): Readonly<Record<(typeof TEMPLATES)[number], Look>> => ({
  "clean-classic": { label: t("cvs.classic"), note: t("cvs.classicNote") },
  compact: { label: t("cvs.compact"), note: t("cvs.compactNote") },
  modern: { label: t("cvs.modern"), note: t("cvs.modernNote") },
});

/** The three looks ApplyCalm's PDF can have. */
export function TemplatePart({ draft, write, off }: PartProps) {
  const { t } = useTranslation();
  const { form, theirs } = draft;
  const all = TEMPLATES.map((id) => ({ id, ...looks(t)[id] }));
  return (
    <>
      <Card title={t("cvs.template")} note={t("cvs.templateHint")}>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t("cvs.template")}
          style={{ gap: SPACE.s, padding: SPACE.l }}
        >
          {all.map(({ id, label, note }) => (
            <Option
              key={id}
              {...{ label, note }}
              chosen={id === form.template}
              disabled={off}
              onChoose={() => write(typing(draft, { template: id }))}
            />
          ))}
        </View>
      </Card>
      {theirs.template === undefined ? null : (
        <Theirs text={all.find(({ id }) => id === theirs.template)?.label ?? theirs.template} />
      )}
    </>
  );
}

/** The row under the entries that opens those the CV does not show. */
function AddEntry({ off, onPress }: { readonly off: boolean; readonly onPress: () => void }) {
  const { t } = useTranslation();
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.m,
        paddingHorizontal: SPACE.l,
        paddingVertical: SPACE.m,
        backgroundColor: pressed ? colours.lit : undefined,
      })}
    >
      <Icon icon={Plus} tone="link" />
      <Words tone="link" weight="strong">
        {t("cvs.addEntry")}
      </Words>
    </Pressable>
  );
}

/** The entries of My profile that the CV shows, in its order, and the way to add another. */
export function EntriesPart({ draft, write, off }: PartProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const navigation = useOpens();
  const { base, form, theirs, lost } = draft;
  const rows = shownEntries(draft).map(({ id, name, org }) => ({
    id,
    name,
    ...(org === "" ? {} : { note: org }),
  }));
  return (
    <>
      <OrderCard
        title={t("cvs.entries")}
        note={t("cvs.entriesHint")}
        none={t("cvs.noEntries")}
        {...{ rows, off }}
        onOrder={(entries) => write(typing(draft, { entries }))}
        onRemove={(gone) =>
          write(typing(draft, { entries: form.entries.filter((id) => id !== gone) }))
        }
      >
        {base.choices.length === rows.length ? null : (
          <AddEntry off={off} onPress={() => navigation.navigate("cvEntries", { id: base.id })} />
        )}
      </OrderCard>
      {lost.length === 0 ? null : (
        <Outside>
          <Said tone="attention">{t("cvs.lost", { names: joined(lost, language) })}</Said>
        </Outside>
      )}
      {theirs.entries === undefined ? null : (
        <Theirs text={namesOf(draft, { entries: theirs.entries }, language)} />
      )}
    </>
  );
}

/** The skills of those entries, which open the page that orders them. */
export function SkillsPart({ draft, off }: PartProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const navigation = useOpens();
  const { base } = draft;
  const [skills, theirs] = [skillsOf(draft), theirSkills(draft)];
  return (
    <>
      <Card title={t("cvs.skills")}>
        {skills.length === 0 ? (
          <View style={{ padding: SPACE.l }}>
            <Words tone="inkMuted">{t("cvs.noSkills")}</Words>
          </View>
        ) : (
          <LinkRow
            label={joined(skills, language)}
            hint={t("cvs.moveHint")}
            disabled={off}
            onPress={() => navigation.navigate("cvSkills", { id: base.id })}
          />
        )}
      </Card>
      {theirs === undefined ? null : <Theirs text={joined(theirs, language)} />}
    </>
  );
}

/** The person's own file, which goes with the CV when they remove it. The phone shows a PDF. */
export function OwnFile({ base, old }: Pick<CvDraft, "base"> & { readonly old: boolean }) {
  const { t } = useTranslation();
  const navigation = useOpens();
  const { id, file } = base;
  if (file === undefined) return null;
  return (
    <Card title={t("sentFile.own")}>
      {file.kind === "pdf" && file.unread !== true ? (
        <LinkRow
          disabled={old}
          label={file.name}
          hint={t("cvs.seeOwn")}
          onPress={() => navigation.navigate("cvFile", { id, own: true })}
        />
      ) : (
        <View style={{ padding: SPACE.l }}>
          <Words>{file.name}</Words>
          {file.unread === true ? (
            <Words size="small" tone="inkMuted">
              {t("cvs.fileUnread")}
            </Words>
          ) : null}
        </View>
      )}
    </Card>
  );
}
