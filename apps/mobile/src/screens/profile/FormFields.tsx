import type { Problem } from "@applycalm/core/profile-forms";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { TFunction } from "i18next";
import { type ReactNode, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { currencyName } from "../../currency-names.ts";
import type { Language } from "../../languages.ts";
import { Card } from "../../parts/Card.tsx";
import { LinkRow } from "../../parts/LinkRow.tsx";
import { Option } from "../../parts/Option.tsx";
import { Outside } from "../../parts/Outside.tsx";
import { Said } from "../../parts/Said.tsx";
import { SectionTitle } from "../../parts/SectionTitle.tsx";
import { Toggle } from "../../parts/Toggle.tsx";
import { useOverKeyboard } from "../../parts/use-over-keyboard.ts";
import { Words } from "../../parts/Words.tsx";
import { type FormDraft, typing } from "../../profile/form-draft.ts";
import type { FormOf } from "../../profile/forms.ts";
import type { Screens } from "../../screens.ts";
import { useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { TextPart, Theirs } from "../cv/TextPart.tsx";
import { fieldsFor, type FormField, problemWords } from "./form-words.ts";

/** The most characters of a text of one line, as the computer takes it. */
const LINE = 200;

interface FieldProps {
  readonly field: FormField;
  readonly draft: FormDraft;
  readonly off: boolean;
  readonly problem: string | undefined;
  /** How often the person pressed Save while this was the first thing to mend. */
  readonly tries: number;
  readonly write: (draft: FormDraft) => void;
}

/** What the computer has for a field that is no text of the person's own. */
function theirWords(t: TFunction, field: FormField, value: string, language: Language): string {
  if (field.type === "box") return value === "on" ? t("profile.yes") : t("profile.no");
  if (field.type === "per") return value === "month" ? t("profile.month") : t("profile.yearly");
  if (field.type === "currency" && value !== "") return currencyName(value, language);
  return value;
}

/** A part with no field of its own, which the page moves to when it is the first thing to mend. */
function Mended({ tries, children }: Pick<FieldProps, "tries"> & { readonly children: ReactNode }) {
  const { part, brings } = useOverKeyboard();
  useEffect(() => {
    if (tries > 0) brings();
  }, [tries, brings]);
  return (
    <View ref={part} collapsable={false} style={{ gap: SPACE.s }}>
      {children}
    </View>
  );
}

/** The salary's currency, which opens the list of all of them. */
function Currency({ field, draft, off, problem, tries }: FieldProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const code = draft.fields[field.name] ?? "";
  return (
    <Mended tries={tries}>
      <Card title={field.label}>
        <LinkRow
          label={code === "" ? t("profile.noCurrency") : currencyName(code, language)}
          disabled={off}
          onPress={() => navigation.navigate("profileCurrency")}
        />
      </Card>
      {problem === undefined ? null : (
        <Outside>
          <Said size="small" tone="danger">
            {problem}
          </Said>
        </Outside>
      )}
    </Mended>
  );
}

/** Whether the pay is for a year or a month. */
function Per({ field, draft, off, write }: FieldProps) {
  const { t } = useTranslation();
  const chosen = draft.fields[field.name];
  const all = [
    { value: "year", label: t("profile.yearly") },
    { value: "month", label: t("profile.month") },
  ];
  return (
    <Card title={field.label}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={field.label}
        style={{ gap: SPACE.s, padding: SPACE.l }}
      >
        {all.map(({ value, label }) => (
          <Option
            key={value}
            label={label}
            chosen={value === chosen}
            disabled={off}
            onChoose={() => write(typing(draft, { [field.name]: value }))}
          />
        ))}
      </View>
    </Card>
  );
}

function Box({ field, draft, off, write }: FieldProps) {
  return (
    <Card>
      <View style={{ paddingHorizontal: SPACE.l, paddingVertical: SPACE.xs }}>
        <Toggle
          label={field.label}
          on={draft.fields[field.name] === "on"}
          disabled={off}
          onTurn={(on) => write(typing(draft, { [field.name]: on ? "on" : "" }))}
        />
      </View>
    </Card>
  );
}

function Text({ field, draft, off, problem, tries, write }: FieldProps) {
  const { name, label, hint, type, keys } = field;
  const long = type === "text";
  // Skills stand on one line and can be many, so their length is said and not cut off.
  const most = long || name === "skills" ? {} : { maxLength: LINE };
  return (
    <TextPart
      {...{ label, problem, tries, ...most }}
      {...(hint === undefined ? {} : { hint })}
      short={!long}
      {...(keys === undefined ? {} : { keys })}
      editable={!off}
      value={draft.fields[name] ?? ""}
      theirs={draft.theirs[name]}
      onChange={(text) => write(typing(draft, { [name]: text }))}
    />
  );
}

function Field(props: FieldProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { field, draft } = props;
  const theirs = draft.theirs[field.name];
  if (field.type === "line" || field.type === "text") return <Text {...props} />;
  const Part = field.type === "box" ? Box : field.type === "per" ? Per : Currency;
  return (
    <>
      <Part {...props} />
      {theirs === undefined ? null : <Theirs text={theirWords(t, field, theirs, language)} />}
    </>
  );
}

interface FormFieldsProps extends Pick<FieldProps, "draft" | "off" | "write"> {
  readonly of: FormOf;
  readonly problems: Partial<Record<string, Problem>>;
  /** How often the person pressed Save, after which what is missing is said. */
  readonly tries: number;
}

/** The fields of the form `of`, one under the other. */
export function FormFields({ of, draft, problems, tries, off, write }: FormFieldsProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const fields = fieldsFor(t, of.kind, draft.fields);
  const first = fields.find(({ name }) => problems[name] !== undefined)?.name;
  return fields.map((field) => {
    const { name, group } = field;
    const problem = tries === 0 ? undefined : problems[name];
    return (
      <View key={name} style={{ gap: SPACE.l }}>
        {group === undefined ? null : (
          <View style={{ gap: SPACE.xs }}>
            <SectionTitle>{group.title}</SectionTitle>
            <Outside>
              <Words size="meta" tone="inkMuted">
                {group.note}
              </Words>
            </Outside>
          </View>
        )}
        <Field
          {...{ field, draft, off, write }}
          problem={problem && problemWords(t, { name, problem }, language)}
          tries={name === first ? tries : 0}
        />
      </View>
    );
  });
}
