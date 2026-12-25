// What a message that came back into the box names past the most a message holds (edit-from.ts).
import { MENTIONS_MOST } from "@applycalm/core/mentions";
import { FIELDS_MOST } from "@applycalm/core/message-fields";
import { useTranslation } from "react-i18next";
import { count, isolated, listed } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import type { BoxDraft } from "./box-draft.ts";
import { nameIn } from "./mention-words.ts";
import { useFieldWords } from "./use-field-words.ts";

/** Names what found no room, and how much a message holds. */
export function useNoRoom() {
  const { t } = useTranslation();
  const [language, locale, words] = [useLanguage(), useLocale(), useFieldWords()];
  return ({ fields, mentions }: Pick<BoxDraft, "fields" | "mentions">): string => {
    const names = [
      ...fields.map((field) => isolated(words(field, fields).whole)),
      ...mentions.map((mention) => nameIn(t, mention)),
    ];
    return t("composer.noRoom", {
      names: listed(names, language),
      fields: count(FIELDS_MOST, locale),
      mentions: count(MENTIONS_MOST, locale),
    });
  };
}
