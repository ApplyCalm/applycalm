import type { FieldKind, PointedField } from "@applycalm/core/message-fields";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { count, isolated, type Locale } from "../format.ts";
import { useLocale } from "../i18n.ts";

/** What the app calls each kind of field. */
const kindsIn = (t: TFunction): Readonly<Record<FieldKind, string>> => ({
  textbox: t("point.kind.text"),
  searchbox: t("point.kind.search"),
  spinbutton: t("point.kind.number"),
  combobox: t("point.kind.list"),
  listbox: t("point.kind.list"),
  slider: t("point.kind.slider"),
  checkbox: t("point.kind.checkbox"),
  radio: t("point.kind.option"),
  switch: t("point.kind.switch"),
  radiogroup: t("point.kind.choices"),
  group: t("point.kind.choices"),
  button: t("point.kind.button"),
  link: t("point.kind.link"),
});

/** A field as the person reads it. */
export interface FieldWords {
  /** Its question in the page's own words, then its group's. */
  readonly name: string;
  /** Its place among the page's fields that read the same, or "" when it is alone. */
  readonly place: string;
  /** Its name with its place. */
  readonly whole: string;
  readonly kind: string;
}

type WordsOf = (field: PointedField, among?: readonly PointedField[]) => FieldWords;

/** Names a field by its question and group, and by what is over it when another `among` reads the same. */
export function fieldWordsIn(t: TFunction, locale: Locale): WordsOf {
  const asked = ({ question, group = "" }: PointedField) => {
    if (question === "") return group === "" ? t("point.unnamed") : group;
    return group === ""
      ? question
      : t("point.inGroup", { group: isolated(group), question: isolated(question) });
  };
  const alike = (one: PointedField, other: PointedField) =>
    asked(one) === asked(other) && one.nth === other.nth && one.of === other.of;
  return (field, among = []) => {
    const { nth, of, over = "" } = field;
    const twin = among.some((other) => alike(field, other) && (other.over ?? "") !== over);
    const name =
      twin && over !== ""
        ? t("point.inGroup", { group: isolated(over), question: isolated(asked(field)) })
        : asked(field);
    const kind = kindsIn(t)[field.kind];
    if (of === 1) return { name, place: "", whole: name, kind };
    const place = t("point.place", { nth: count(nth, locale), of: count(of, locale) });
    return { name, place, whole: t("point.numbered", { name: isolated(name), place }), kind };
  };
}

export function useFieldWords(): WordsOf {
  const { t } = useTranslation();
  return fieldWordsIn(t, useLocale());
}
