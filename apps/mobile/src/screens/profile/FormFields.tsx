import { readPreferences } from "@applycalm/core/preference-form";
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
import { salaryWords } from "./profile-words.ts";

/** The most characters of a text of one line, as the computer takes it. */
const LINE = 200;

interface FieldProps {
  readonly field: FormField;
  readonly draft: FormDraft;
  readonly off: boolean;
  readonly problem: string | undefined;
  /** How often this was the first thing to mend, or to choose, which the page then moves to. */
  readonly tries: number;
  readonly write: (draft: FormDraft) => void;
}

/** What the computer has for a field that is no text of the person's own. */
function theirWords(t: TFunction, field: FormField, value: string): string {
  // The end of a job, which one side says with the switch and the other with a year.
  if (field.name === "current") {
    if (value === "") return value;
    return value === "on" ? t("profile.current") : t("profile.leftIn", { year: value });
  }
  if (field.type === "box") return value === "on" ? t("profile.yes") : t("profile.no");
  return value;
}

/** The salary the computer has, which the form stands on since the clash. */
function theirPay(t: TFunction, { base }: FormDraft, language: Language): string {
  const read = readPreferences((name) => base.fields[name] ?? "");
  const salary = "input" in read ? read.input.salary : undefined;
  return (salary && salaryWords(t, salary, language)) ?? "";
}

/** A part with no text field of its own, which the page moves to as it does to one. */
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
function Currency({ field, draft, off, problem }: FieldProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const code = draft.fields[field.name] ?? "";
  const { salaryLow = "", salaryHigh = "" } = draft.fields;
  const alone = code !== "" && `${salaryLow}${salaryHigh}`.trim() === "";
  return (
    <>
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
      {alone ? (
        <Outside>
          <Words size="meta" tone="inkMuted">
            {t("profile.currencyAlone")}
          </Words>
        </Outside>
      ) : null}
    </>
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
  const { name, label, hint, type, keys, fills } = field;
  const long = type === "text";
  // Skills stand on one line and can be many, so their length is said and not cut off.
  const most = long || name === "skills" ? {} : { maxLength: LINE };
  return (
    <TextPart
      {...{ label, problem, tries, ...most }}
      {...(hint === undefined ? {} : { hint })}
      short={!long}
      {...(keys === undefined ? {} : { keys })}
      {...(fills === undefined ? {} : { fills })}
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
    <Mended tries={props.tries}>
      <Part {...props} />
      {theirs === undefined ? null : (
        <Theirs
          text={
            field.name === "salaryPer" ? theirPay(t, draft, language) : theirWords(t, field, theirs)
          }
        />
      )}
    </Mended>
  );
}

interface FormFieldsProps extends Pick<FieldProps, "draft" | "off" | "write"> {
  readonly of: FormOf;
  readonly problems: Partial<Record<string, Problem>>;
  /** How often the person pressed Save, after which what is missing is said. */
  readonly tries: number;
  /** How often the computer had another version, after which the first field both changed is shown. */
  readonly clashes: number;
}

/** The fields of the form `of`, one under the other. */
export function FormFields(props: FormFieldsProps) {
  const { of, draft, problems, tries, clashes, off, write } = props;
  const { t } = useTranslation();
  const language = useLanguage();
  const fields = fieldsFor(t, of.kind, draft.fields);
  const first = fields.find(({ name }) => problems[name] !== undefined)?.name;
  const both = fields.find(({ name }) => draft.theirs[name] !== undefined)?.name;
  const moves = (name: string) => {
    if (first !== undefined) return name === first ? tries : 0;
    return name === both ? clashes : 0;
  };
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
          tries={moves(name)}
        />
      </View>
    );
  });
}
