import { useTranslation } from "react-i18next";
import { useFrameData } from "./frame-data.ts";
import { originNames } from "./families.ts";

/** Gives the words of the mark on a fork's row. They name the row it came from, if there is one. */
export function useForkMarks(): (id: string) => { readonly fork?: string } {
  const { t } = useTranslation();
  const { workingOn, settled = [] } = useFrameData();
  const names = originNames([...workingOn, ...settled]);
  return (id) => {
    if (!names.has(id)) return {};
    const name = names.get(id);
    if (name === null) return { fork: t("fork.fromDeleted") };
    return { fork: name === undefined ? t("fork.mark") : t("fork.of", { name }) };
  };
}
