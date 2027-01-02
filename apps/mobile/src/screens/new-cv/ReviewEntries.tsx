import { FIELD } from "@applycalm/core/import-fields";
import { endCheck, type FieldProblem, type ProblemsByField } from "@applycalm/core/import-read";
import type { ReviewEntry, ReviewGroup } from "@applycalm/core/import-review";
import { linesOf, skillsKept } from "@applycalm/core/profile-forms";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { isolated, joined } from "../../isolated.ts";
import { directionOf } from "../../languages.ts";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Option } from "../../parts/Option.tsx";
import { Said } from "../../parts/Said.tsx";
import { Toggle } from "../../parts/Toggle.tsx";
import { Words } from "../../parts/Words.tsx";
import type { Screens } from "../../screens.ts";
import { useDirection, useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { TextPart } from "../cv/TextPart.tsx";
import { Mended } from "../profile/FormFields.tsx";
import { endAskWords, entryName, entryTime, jobTime, problemWords } from "./review-words.ts";
import { TheirPart } from "./TheirPart.tsx";

/** What the fields of the review hold, how a change reaches them, and what Save can't take. */
export interface ReviewFields {
  readonly get: (name: string) => string;
  readonly write: (name: string, value: string) => void;
  /** Nothing can be changed now. */
  readonly off: boolean;
  /** Those Save met the last time, as far as they are still there. */
  readonly problems: ProblemsByField;
  /** The first field to mend, and how often Save met it. The page then moves there. */
  readonly first: { readonly field: string | undefined; readonly tries: number };
  /** What the computer has in each field that was changed there and here. */
  readonly theirs: Readonly<Record<string, string>>;
  /** The entries whose end the person has to give, by id. */
  readonly asked: ReadonlySet<string>;
}

interface EntryProps {
  readonly entry: ReviewEntry;
  readonly fields: ReviewFields;
}

interface EndYearProps {
  readonly name: string;
  readonly wrong: FieldProblem | undefined;
  readonly fields: ReviewFields;
}

/** The year an entry ended, where that is another than the file says. */
function EndYear({ name, wrong, fields }: EndYearProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { get, write, off, problems, first } = fields;
  const met = problems[name] === undefined ? undefined : wrong;
  return (
    <TextPart
      short
      inCard
      label={t("newCv.review.endYear")}
      hint={t("profile.yearHint", { example: 2022 })}
      keys="digits"
      value={get(name)}
      editable={!off}
      problem={met === undefined ? undefined : problemWords(t, met, language)}
      tries={first.field === name ? first.tries : 0}
      onChange={(value) => write(name, value)}
    />
  );
}

/** Asks when the entry `name` ended, whose dates in the file can't both be right. */
function EndAsked({ entry, name: called, fields }: EntryProps & { readonly name: string }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { get, write, off, problems, first } = fields;
  const [name, yearName] = [FIELD.entryEnd(entry.id), FIELD.entryEndYear(entry.id)];
  if (!fields.asked.has(entry.id)) return null;
  const isFirst = first.field === name;
  const asks = endAskWords(t, entry, called, language);
  const [, wrong] = endCheck(entry, get);
  const needed = problems[name] !== undefined && wrong === "required";
  const choices = [
    { value: "other", label: t("newCv.review.ended") },
    { value: "now", label: t("newCv.review.goesOn") },
  ];
  return (
    <Mended tries={isFirst ? first.tries : 0}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={asks}
        style={{ gap: SPACE.s, paddingTop: SPACE.s }}
      >
        <Words size="small" weight="strong">
          {asks}
        </Words>
        {choices.map(({ value, label }) => (
          <Option
            key={value}
            label={label}
            chosen={get(name) === value}
            disabled={off}
            onChoose={() => write(name, value)}
          />
        ))}
        <Words size="small" tone="inkMuted">
          {t("newCv.review.endStart")}
        </Words>
      </View>
      {get(name) === "other" ? <EndYear name={yearName} wrong={wrong} fields={fields} /> : null}
      {needed ? (
        <Said size="small" tone="danger">
          {t("newCv.review.endNeeded")}
        </Said>
      ) : null}
      <TheirPart kind="end" there={fields.theirs[name]} />
    </Mended>
  );
}

/** What the computer has of an entry's name, lines and skills that were changed there and here. */
function TheirFacts({ inForm, theirs }: Pick<ReviewFields, "theirs"> & { inForm: string[] }) {
  const there = inForm.flatMap((field) => theirs[field] ?? []);
  const text = there.filter((one) => one !== "").join("\n");
  return <TheirPart kind="text" there={there.length === 0 ? undefined : text} />;
}

/** Every line and skill of an entry as Save writes them. */
function Facts({ entry, fields: { get } }: EntryProps) {
  const own = useDirection();
  const language = useLanguage();
  const lines = linesOf(get(FIELD.entryText(entry.id)));
  const skills = skillsKept(get(FIELD.entrySkills(entry.id)), entry.skills);
  return (
    <>
      {lines.map((line, at) => (
        // A file may say one line twice, so its place keeps each key apart.
        <View key={`${at} ${line}`} style={{ direction: directionOf(line, own) }}>
          <Words size="small">{line}</Words>
        </View>
      ))}
      {skills.length === 0 ? null : (
        <Words size="small" tone="inkMuted">
          {joined(skills, language)}
        </Words>
      )}
    </>
  );
}

/** One entry of the file: whether it is kept, all it says, and the way to correct it. */
function Entry({ entry, group, fields }: EntryProps & { readonly group: ReviewGroup }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const { get, write, off, problems, first } = fields;
  const { id } = entry;
  const name = entryName(t, { group, entry }, get);
  const keep = FIELD.keep(id);
  const kept = get(keep) === "on";
  const time = entryTime(t, entry, get, language);
  const inForm = [FIELD.entryName(id), FIELD.entryText(id), FIELD.entrySkills(id)];
  const wrong = inForm.find((field) => problems[field] !== undefined);
  return (
    <Mended tries={first.field !== undefined && inForm.includes(first.field) ? first.tries : 0}>
      <View style={{ gap: SPACE.s, padding: SPACE.l }}>
        <Toggle
          strong
          label={name}
          on={kept}
          disabled={off}
          onTurn={(on) => write(keep, on ? "on" : "")}
        />
        {time === undefined ? null : (
          <Words size="small" tone="inkMuted">
            {time}
          </Words>
        )}
        {kept ? (
          <>
            <Facts entry={entry} fields={fields} />
            <TheirFacts inForm={inForm} theirs={fields.theirs} />
            {wrong === undefined ? null : (
              <Said size="small" tone="danger">
                {t("newCv.review.mend", { entry: isolated(name) })}
              </Said>
            )}
            <Button
              kind="quiet"
              label={t("newCv.review.edit")}
              hint={name}
              disabled={off}
              onPress={() => navigation.navigate("newCvEntry", { id })}
            />
          </>
        ) : (
          <Words size="small" tone="inkMuted">
            {t("newCv.review.leftOut")}
          </Words>
        )}
        <TheirPart kind="switch" there={fields.theirs[keep]} />
        <EndAsked entry={entry} name={entry.type === "role" ? group.role : name} fields={fields} />
      </View>
    </Mended>
  );
}

interface GroupProps {
  readonly group: ReviewGroup;
  readonly fields: ReviewFields;
}

/** A job or an organisation with what the file says of it. */
export function Group({ group, fields }: GroupProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { org, role, known, keptOut, entries } = group;
  const isKept = ({ id }: ReviewEntry) => fields.get(FIELD.keep(id)) === "on";
  const own = entries.find(({ type }) => type === "role");
  const jobOnly = !known && own !== undefined && !isKept(own) && entries.some(isKept);
  const time = role === "" ? undefined : jobTime(t, group, fields.get, language);
  const heading = [role, org, time].flatMap((part) => (part ? [part] : []));
  const note = known ? t("newCv.review.knownJob") : undefined;
  const more = keptOut ? t("newCv.review.keptOut") : note;
  return (
    <Card
      within
      title={heading.length === 0 ? t("newCv.review.noPlace") : joined(heading, language)}
      {...(more === undefined ? {} : { note: more })}
      stands={
        jobOnly ? (
          <Said size="small" tone="attention">
            {t("newCv.review.jobOnly")}
          </Said>
        ) : undefined
      }
    >
      {entries.map((entry) => (
        <Entry key={entry.id} {...{ entry, group, fields }} />
      ))}
    </Card>
  );
}
