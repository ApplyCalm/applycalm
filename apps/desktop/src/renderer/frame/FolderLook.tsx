import { Icon } from "@applycalm/ui";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { SavedSearch } from "../../shared/searches.ts";
import { useLocale } from "../i18n.ts";
import { lookSign } from "./look-sign.ts";
import { useSeen } from "./visits.ts";

/** The sign of one search, on its folder. */
export function FolderLook({ search }: { readonly search: SavedSearch }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const found = lookSign(t, locale, [search], useSeen());
  if (found === undefined) return null;
  const { sign } = found;
  return (
    <span data-part="folder-look" title={sign.words} className="flex">
      {sign.kind === "count" ? (
        <span aria-hidden="true" className="text-small font-medium text-attention tabular-nums">
          {sign.count}
        </span>
      ) : sign.kind === "works" ? (
        <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
      ) : (
        <Icon icon={CircleAlert} className="text-attention" />
      )}
      <span className="sr-only">{sign.words}</span>
    </span>
  );
}
