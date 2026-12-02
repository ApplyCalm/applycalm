import { FileUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { Button, Icon } from "@applycalm/ui";

/** Before any file: where to drop the CVs, the button that does the same, and what happens next. */
export function ChooseFiles() {
  const { t } = useTranslation();
  const language = useLanguage();
  const steps = [t("import.stepRead"), t("import.stepSort"), t("import.stepCheck")];
  return (
    <div className="flex flex-col gap-8">
      <div
        data-part="drop"
        className="flex flex-col items-center gap-3 rounded-sheet border border-dashed border-line-strong bg-raised px-6 py-10 text-center"
      >
        <span
          aria-hidden="true"
          className="grid size-10 place-items-center rounded-card border border-line bg-surface text-ink-muted"
        >
          <Icon icon={FileUp} />
        </span>
        <p className="text-heading font-medium">{t("import.drop")}</p>
        <p className="max-w-md text-small text-ink-muted">{t("import.dropHint")}</p>
        {/* A button does what dropping does, so no one needs to drag (WCAG 2.2, 2.5.7). */}
        <Button kind="main" icon={FileUp}>
          {t("import.choose")}
        </Button>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-heading font-medium">{t("import.next")}</h2>
        <ol className="flex flex-col gap-2">
          {steps.map((step, index) => (
            <li key={step} className="flex items-baseline gap-3 text-body">
              <span className="w-4 shrink-0 text-small text-ink-muted tabular-nums">
                {count(index + 1, language)}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
