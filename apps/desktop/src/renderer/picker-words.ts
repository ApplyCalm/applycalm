import type { PickerWords } from "@applycalm/ui";
import type { TFunction } from "i18next";

/** The words of every picker's search box, in the interface's language. */
export const pickerWords = (t: TFunction): PickerWords => ({
  search: t("picker.search"),
  none: t("picker.none"),
});
