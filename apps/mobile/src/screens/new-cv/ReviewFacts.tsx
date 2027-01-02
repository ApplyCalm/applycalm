// What the review says of the CV itself and of the person: the CV's name, title and summary, each new
// contact fact, the links, and what My profile has already.
import { FIELD } from "@applycalm/core/import-fields";
import type { ContactChoice, ImportReview } from "@applycalm/core/import-review";
import { IMPORT_MAX } from "@applycalm/core/import-review";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { joined } from "../../isolated.ts";
import { nameOfLanguage } from "../../language-names.ts";
import { directionOf } from "../../languages.ts";
import { Card } from "../../parts/Card.tsx";
import { Fact } from "../../parts/Fact.tsx";
import { Option } from "../../parts/Option.tsx";
import { Toggle } from "../../parts/Toggle.tsx";
import { Words } from "../../parts/Words.tsx";
import { useDirection, useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { TextPart } from "../cv/TextPart.tsx";
import { contactLabels, problemWords } from "./review-words.ts";
import type { ReviewFields } from "./ReviewEntries.tsx";
import { TheirPart } from "./TheirPart.tsx";

interface PartProps {
  readonly review: ImportReview;
  readonly fields: ReviewFields;
}

/** What is wrong with the field `name`, how often the page has to move there for it, and what the
 * computer has in it. */
function useMending({ problems, first, theirs }: ReviewFields) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (name: string) => {
    const problem = problems[name];
    return {
      problem: problem === undefined ? undefined : problemWords(t, problem, language),
      tries: first.field === name ? first.tries : 0,
      theirs: theirs[name],
    };
  };
}

/** The summary of the CV, which the person keeps or leaves out. */
function Summary({ text, fields }: { readonly text: string; readonly fields: ReviewFields }) {
  const { t } = useTranslation();
  const own = useDirection();
  const { get, write, off, theirs } = fields;
  const name = FIELD.cvSummary(0);
  return (
    <View style={{ gap: SPACE.s, padding: SPACE.l }}>
      <Toggle
        label={t("cvs.summary")}
        on={get(name) === "on"}
        disabled={off}
        onTurn={(on) => write(name, on ? "on" : "")}
      />
      {get(name) === "on" ? (
        <View style={{ direction: directionOf(text, own) }}>
          <Words size="small">{text}</Words>
        </View>
      ) : (
        <Words size="small" tone="inkMuted">
          {t("newCv.review.leftOut")}
        </Words>
      )}
      <TheirPart kind="switch" there={theirs[name]} />
    </View>
  );
}

/** The CV's name, its title, which file employers get, its language and its summary. */
export function CvPart({ review, fields }: PartProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const mending = useMending(fields);
  const [cv] = review.cvs;
  if (cv === undefined) return null;
  const { get, write, off } = fields;
  const [name, title] = [FIELD.cvName(0), FIELD.cvTitle(0)];
  return (
    <>
      <TextPart
        short
        label={t("newCv.review.cvName")}
        hint={t("cvs.nameHint")}
        value={get(name)}
        maxLength={IMPORT_MAX.cvName}
        editable={!off}
        {...mending(name)}
        onChange={(value) => write(name, value)}
      />
      <TextPart
        short
        label={t("cvs.titleOf")}
        hint={t("cvs.titleHint")}
        value={get(title)}
        maxLength={IMPORT_MAX.title}
        editable={!off}
        {...mending(title)}
        onChange={(value) => write(title, value)}
      />
      <Card>
        <Fact name={t("cvs.sent")}>
          <Words size="small">{t("newCv.review.whichFile")}</Words>
        </Fact>
        <Fact name={t("cvs.language")}>
          <Words>{nameOfLanguage(cv.language, language) ?? cv.language}</Words>
        </Fact>
        {cv.summary === undefined ? null : <Summary text={cv.summary} fields={fields} />}
      </Card>
    </>
  );
}

/** One fact the file gives, which the person keeps, leaves out or passes over for the one they have. */
function ContactFact({
  fact,
  fields,
}: {
  readonly fact: ContactChoice;
  readonly fields: ReviewFields;
}) {
  const { t } = useTranslation();
  const label = contactLabels(t)[fact.field];
  const name = FIELD.contact(fact.field);
  const { get, write, off } = fields;
  const address = fact.field === "phone" || fact.field === "email";
  if (fact.choices.length === 1)
    return (
      <Fact name={label}>
        <Words address={address}>{fact.choices[0]}</Words>
      </Fact>
    );
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ gap: SPACE.s, padding: SPACE.l }}
    >
      <Words size="small" tone="inkMuted">
        {label}
      </Words>
      {fact.choices.map((choice) => (
        <Option
          key={choice}
          address={address && choice !== ""}
          label={choice === "" ? t("newCv.review.leaveOut") : choice}
          chosen={get(name) === choice}
          disabled={off}
          onChoose={() => write(name, choice)}
        />
      ))}
      <TheirPart kind="fact" there={fields.theirs[name]} />
    </View>
  );
}

/** The contact facts that go into My profile, and the name where the file gives none. */
export function ContactPart({ review, fields }: PartProps) {
  const { t } = useTranslation();
  const mending = useMending(fields);
  const { get, write, off } = fields;
  return (
    <>
      {review.nameMissing ? (
        <TextPart
          short
          label={t("profile.fullName")}
          hint={t("newCv.review.nameMissing")}
          value={get(FIELD.fullName)}
          maxLength={IMPORT_MAX.fullName}
          editable={!off}
          {...mending(FIELD.fullName)}
          onChange={(value) => write(FIELD.fullName, value)}
        />
      ) : null}
      {review.contact.length === 0 ? null : (
        <Card title={t("profile.contactTitle")} note={t("newCv.review.contactNote")}>
          {review.contact.map((fact) => (
            <ContactFact key={fact.field} fact={fact} fields={fields} />
          ))}
        </Card>
      )}
    </>
  );
}

/** The links of the file that My profile lacks, each with its switch. */
export function LinksPart({ review, fields: { get, write, off, theirs } }: PartProps) {
  const { t } = useTranslation();
  const links = review.whole?.links ?? [];
  if (links.length === 0) return null;
  return (
    <Card title={t("profile.links")}>
      {links.map((link) => (
        <View
          key={link}
          style={{ gap: SPACE.xs, paddingHorizontal: SPACE.l, paddingVertical: SPACE.xs }}
        >
          <Toggle
            address
            label={link}
            on={get(FIELD.link(link)) === "on"}
            disabled={off}
            onTurn={(on) => write(FIELD.link(link), on ? "on" : "")}
          />
          <TheirPart kind="switch" there={theirs[FIELD.link(link)]} />
        </View>
      ))}
    </Card>
  );
}

/** What My profile has already, which the new CV shows as it stands there. */
export function HeldPart({ review }: Pick<PartProps, "review">) {
  const { t } = useTranslation();
  const language = useLanguage();
  const held = review.whole?.held ?? [];
  if (held.length === 0) return null;
  return (
    <Card title={t("newCv.review.held")} note={t("newCv.review.heldHelp")}>
      {held.map(({ org, title }, at) => (
        // Two jobs may share a title at one place, so the place in the list tells them apart.
        <View key={`${at} ${title}`} style={{ padding: SPACE.l }}>
          <Words>{joined(org === "" ? [title] : [title, org], language)}</Words>
        </View>
      ))}
    </Card>
  );
}
