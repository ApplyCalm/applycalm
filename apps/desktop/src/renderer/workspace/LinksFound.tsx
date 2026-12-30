// What the message box of a new application found in a pasted list of job links, before it goes.
import { Icon } from "@applycalm/ui";
import { Link } from "lucide-react";
import { useTranslation } from "react-i18next";
import { LINKS_MAX, type SentJob } from "../../shared/sent-job.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";

/** How many applications `job` starts and what it leaves out, where the box holds several links. */
export function LinksFound({ job }: { readonly job: SentJob }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const says = () => {
    if (job.kind === "tooMany")
      return [
        t("start.linksTooMany", { n: count(job.found, locale), most: count(LINKS_MAX, locale) }),
      ];
    if (job.kind !== "links") return [];
    const [found, { twice, leftOut }] = [job.links.length, job];
    return [
      t("start.linksFound", { count: found, n: count(found, locale) }),
      ...(twice > 0 ? [t("start.linksTwice", { count: twice, n: count(twice, locale) })] : []),
      ...(leftOut > 0
        ? [t("start.linesLeftOut", { count: leftOut, n: count(leftOut, locale) })]
        : []),
    ];
  };
  const words = says();
  // The region is there before its words, so a screen reader says them when they come.
  return (
    <p
      role="status"
      data-part="links-found"
      className={words.length > 0 ? "mx-4 mb-2 flex gap-2 text-small text-ink-muted" : "sr-only"}
    >
      {words.length > 0 ? <Icon icon={Link} className="mt-0.5" /> : null}
      <span>{words.join(" ")}</span>
    </p>
  );
}
