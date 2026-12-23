import { Button } from "@applycalm/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** A change that could not be saved, over the page, until the person dismisses it. */
export function SaveNotice({
  children,
  onDismiss,
}: {
  readonly children: ReactNode;
  readonly onDismiss: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 border-b border-line bg-raised px-4 py-2 text-body text-danger"
    >
      <span className="min-w-0 break-words">{children}</span>
      <Button size="small" onClick={onDismiss}>
        {t("errors.dismiss")}
      </Button>
    </div>
  );
}
