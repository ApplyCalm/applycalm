import type { FieldKind, PointedField } from "@applycalm/core/message-fields";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { count, isolated } from "../format.ts";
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
  /** Its question in the page's own words, with its group's, and its place among equal ones. */
  readonly name: string;
  readonly kind: string;
}

export function useFieldWords(): (field: PointedField) => FieldWords {
  const { t } = useTranslation();
  const locale = useLocale();
  const asked = ({ question, group = "" }: PointedField) => {
    if (question === "") return group === "" ? t("point.unnamed") : group;
    return group === ""
      ? question
      : t("point.inGroup", { group: isolated(group), question: isolated(question) });
  };
  return (field) => {
    const [name, { kind, nth, of }] = [asked(field), field];
    const place = { name: isolated(name), nth: count(nth, locale), of: count(of, locale) };
    return { name: of > 1 ? t("point.numbered", place) : name, kind: kindsIn(t)[kind] };
  };
}
