import { useTranslation } from "react-i18next";
import { useFrameData } from "./frame-data.ts";
import { originNames } from "./families.ts";

type Rows = Parameters<typeof originNames>[0];

/**
 * Gives the words of the mark on a fork's row, which name the row it came from, if there is one.
 * `found` are rows that the sidebar's own lists may not have.
 */
export function useForkMarks(found: Rows = []): (id: string) => { readonly fork?: string } {
  const { t } = useTranslation();
  const { workingOn, settled = [] } = useFrameData();
  const names = originNames([...found, ...workingOn, ...settled]);
  return (id) => {
    if (!names.has(id)) return {};
    const name = names.get(id);
    if (name === null) return { fork: t("fork.fromDeleted") };
    return { fork: name === undefined ? t("fork.mark") : t("fork.of", { name }) };
  };
}
