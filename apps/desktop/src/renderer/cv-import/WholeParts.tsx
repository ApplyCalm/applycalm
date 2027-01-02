// What the review of a file from a phone shows besides, so that it holds all that Save writes: the
// summary and the links, each with a tick, and what My profile has already.
import { useTranslation } from "react-i18next";
import type { ImportReview } from "@applycalm/core/import-review";
import { FIELD } from "@applycalm/core/import-fields";
import { CheckboxField, ContentText, Dot } from "@applycalm/ui";
import type { RowFields } from "./FoundRow.tsx";
import { Section } from "./ReviewSection.tsx";

interface PartsProps {
  /** What the review of a phone's file has besides, and another has not. */
  readonly parts: ImportReview["whole"] | undefined;
}

interface CvSummaryProps extends Partial<RowFields> {
  readonly at: number;
  readonly text: string;
}

/** The summary the CV gets. One of a phone's file has a tick, as the person may leave it out. */
export function CvSummary({ at, text, fields, change }: CvSummaryProps) {
  const { t } = useTranslation();
  const name = FIELD.cvSummary(at);
  return (
    <div className="flex flex-col gap-1">
      {fields === undefined || change === undefined ? (
        <p className="text-small text-ink-muted">{t("import.given.summary")}</p>
      ) : (
        <CheckboxField
          label={t("import.given.summary")}
          defaultChecked={fields(name) === "on"}
          onCheckedChange={(checked) => change(name, checked ? "on" : "")}
        />
      )}
      <ContentText className="text-body wrap-anywhere">{text}</ContentText>
    </div>
  );
}

/** The links of the file that My profile lacks, each with a tick. */
export function LinksFound({ parts, fields, change }: RowFields & PartsProps) {
  const { t } = useTranslation();
  const links = parts?.links ?? [];
  if (links.length === 0) return null;
  return (
    <Section title={t("import.whole.links")}>
      <ul className="flex flex-col gap-2 rounded-card border border-line bg-raised px-4 py-3">
        {links.map((link) => (
          <li key={link}>
            <CheckboxField
              label={
                <bdi dir="ltr" className="wrap-anywhere">
                  {link}
                </bdi>
              }
              defaultChecked={fields(FIELD.link(link)) === "on"}
              onCheckedChange={(checked) => change(FIELD.link(link), checked ? "on" : "")}
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** What My profile has already, which the new CV shows as it stands there. */
export function HeldAlready({ parts }: PartsProps) {
  const { t } = useTranslation();
  const held = parts?.held ?? [];
  if (held.length === 0) return null;
  return (
    <Section title={t("import.whole.held")}>
      <p className="text-small text-pretty text-ink-muted">{t("import.whole.heldHelp")}</p>
      <ul className="flex flex-col gap-1 text-small">
        {held.map(({ org, title }, at) => (
          // Two jobs may share a title at one place, so the place in the list tells them apart.
          <li key={`${at} ${title}`} className="flex flex-wrap items-center gap-x-2">
            <bdi className="font-medium">{title}</bdi>
            {org === "" ? null : (
              <>
                <Dot />
                <bdi className="text-ink-muted">{org}</bdi>
              </>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
