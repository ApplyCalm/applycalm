import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/**
 * The PDF viewer's place while the PDF opens or after it failed: as tall as the open viewer, so the
 * dialog keeps its size, with the state the tests and a screen reader read.
 */
export function PdfBox({ state }: { readonly state: "opening" | "failed" }) {
  const { t } = useTranslation();
  let said: ReactNode = null;
  if (state === "failed")
    said = (
      <p role="alert" className="text-body text-danger">
        {t("pdf.failed")}
      </p>
    );
  return (
    <div
      data-pdf=""
      data-state={state}
      aria-busy={state === "opening"}
      className="grid h-screen min-h-0 place-items-center rounded-card bg-sunken"
    >
      {said}
    </div>
  );
}
