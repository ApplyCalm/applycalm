import { FileUp } from "lucide-react";
import type { DragEvent } from "react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { Button, Icon, PAGE_ICON } from "@applycalm/ui";
import { Opening } from "./Opening.tsx";
import type { ImportActions } from "./view.ts";

// The page takes the drop, so the window never opens a dropped file as a page.
const take = (event: DragEvent) => event.preventDefault();

interface ChooseFilesProps {
  readonly actions: ImportActions | undefined;
  /** The first files are being opened. */
  readonly opening: boolean;
}

/** Before any file: where to drop the CVs, the button that does the same, and what happens next. */
export function ChooseFiles({ actions, opening }: ChooseFilesProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const steps = [t("import.stepRead"), t("import.stepSort"), t("import.stepCheck")];
  const drop = (event: DragEvent) => {
    event.preventDefault();
    actions?.drop([...event.dataTransfer.files]);
  };
  return (
    <div className="flex flex-col gap-8">
      <div
        data-part="drop"
        onDragOver={take}
        onDrop={drop}
        className="flex flex-col items-center gap-3 rounded-sheet border border-dashed border-line-strong bg-raised px-6 py-10 text-center"
      >
        <span
          aria-hidden="true"
          className="grid size-10 place-items-center rounded-card border border-line bg-surface text-ink-muted"
        >
          <Icon icon={FileUp} className={PAGE_ICON.pink} />
        </span>
        <p className="text-heading font-medium">{t("import.drop")}</p>
        {opening ? (
          <Opening />
        ) : (
          <p className="max-w-md text-small text-ink-muted">{t("import.dropHint")}</p>
        )}
        {/* A button does what dropping does, so no one needs to drag (WCAG 2.2, 2.5.7). */}
        <Button kind="main" icon={FileUp} disabled={opening} onClick={actions?.choose}>
          {t("import.choose")}
        </Button>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-heading font-medium">{t("import.next")}</h2>
        <ol className="flex flex-col gap-2">
          {steps.map((step, index) => (
            <li key={step} className="flex items-baseline gap-3 text-body">
              <span className="w-4 shrink-0 text-small text-ink-muted tabular-nums">
                {count(index + 1, locale)}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
