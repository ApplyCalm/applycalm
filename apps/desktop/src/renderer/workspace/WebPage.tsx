import { Paperclip } from "lucide-react";
import { use } from "react";
import { useTranslation } from "react-i18next";
import type { Field, WebPage as Page } from "../preview/model.ts";
import { Icon } from "@applycalm/ui";
import { CoveredContext } from "../frame/covered.ts";

function FieldView({ field }: { readonly field: Field }) {
  const box = "mt-1 rounded-control border border-line-strong bg-surface px-3 text-body";
  return (
    <div>
      <p className="text-small font-medium">{field.name}</p>
      {field.kind === "file" ? (
        <p className="mt-1 inline-flex h-8 items-center gap-2 rounded-control border border-line px-3 text-small">
          <Icon icon={Paperclip} className="text-ink-muted" />
          <bdi>{field.value}</bdi>
        </p>
      ) : (
        <p
          className={
            field.kind === "long" ? `${box} min-h-24 py-2` : `${box} flex h-9 items-center`
          }
        >
          <bdi>{field.value}</bdi>
        </p>
      )}
    </div>
  );
}

/**
 * A stand-in for the employer's page, drawn from made-up data. In the product the page is a
 * native view that the app cannot draw over (ARCHITECTURE §4), so it holds no heading of the app's.
 */
export function WebPage({ page }: { readonly page: Page }) {
  const { t } = useTranslation();
  const covered = use(CoveredContext);
  return (
    <div
      data-part={covered ? undefined : "page"}
      data-site=""
      role="region"
      aria-label={t("browser.page")}
      tabIndex={0}
      className="min-h-0 flex-1 overflow-y-auto bg-paper text-ink outline-none"
    >
      <div
        lang={page.language}
        dir={page.language === "ar" ? "rtl" : "ltr"}
        className="max-w-2xl px-8 py-8"
      >
        <p className="text-small font-medium text-ink-muted">{page.company}</p>
        <p className="mt-1 text-title font-semibold">{page.heading}</p>
        <p className="text-small text-ink-muted">{page.place}</p>
        {page.intro?.map((paragraph) => (
          <p key={paragraph} className="mt-4 text-body leading-relaxed">
            {paragraph}
          </p>
        ))}
        {page.fields.length === 0 ? null : (
          <div className="mt-6 flex flex-col gap-4">
            {page.fields.map((field) => (
              <FieldView key={field.name} field={field} />
            ))}
          </div>
        )}
        {page.submit === undefined ? null : (
          <p className="mt-6 inline-flex h-9 items-center rounded-control bg-ink px-4 text-body font-medium text-surface">
            {page.submit}
          </p>
        )}
      </div>
    </div>
  );
}
