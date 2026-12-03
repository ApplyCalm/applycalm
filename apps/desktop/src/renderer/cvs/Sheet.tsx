import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import { directionOf } from "../../shared/settings.ts";
import { useLanguage } from "../i18n.ts";

/** The picture the main process drew for one CV, or that it could not draw it. */
type Drawn =
  | { readonly of: PrintableCv; readonly picture: string }
  | { readonly of: PrintableCv; readonly failed: true };

// The paper the picture lies on, which stays light in dark mode.
const PAPER = "min-h-40 overflow-hidden rounded-sheet bg-paper shadow-sheet";

interface SheetProps {
  /** What the CV prints. A caller keeps it the same object while the CV is unchanged. */
  readonly printable: PrintableCv;
  /** The CV's name, which the picture's text alternative gives. */
  readonly name: string;
}

/**
 * The CV as it prints: a picture of the print template, which the main process draws, on a sheet
 * that stays the light paper colour in dark mode, as a printed page does (ARCHITECTURE §7).
 */
export function Sheet({ printable, name }: SheetProps) {
  const { t } = useTranslation();
  // The page is in the CV's language, and what is read aloud of it is in the app's.
  const language = useLanguage();
  const own = { lang: language, dir: directionOf(language) };
  const [drawn, setDrawn] = useState<Drawn | undefined>(undefined);
  // The CV whose picture the page has decoded and shows, which ends the sheet's busy state.
  const [decoded, setDecoded] = useState<PrintableCv | undefined>(undefined);
  useEffect(() => {
    let open = true;
    const draw = async () => {
      try {
        const picture = await window.applycalm.cvSheet(printable);
        if (open) setDrawn({ of: printable, picture });
      } catch (error) {
        // The sheet says it could not be drawn. The cause goes to the console.
        console.error(error);
        if (open) setDrawn({ of: printable, failed: true });
      }
    };
    void draw();
    return () => {
      open = false;
    };
  }, [printable]);
  const shown = drawn?.of === printable ? drawn : undefined;
  const busy = shown === undefined || ("picture" in shown && decoded !== printable);
  return (
    <div
      data-paper=""
      data-sheet=""
      lang={printable.language}
      dir={printable.direction}
      aria-busy={busy}
      className={PAPER}
    >
      {shown === undefined ? null : "picture" in shown ? (
        <img
          {...own}
          src={shown.picture}
          alt={t("cvs.sheet", { name })}
          onLoad={() => setDecoded(printable)}
          className="block h-auto w-full"
        />
      ) : (
        <p {...own} className="px-6 py-5 text-small text-ink-muted">
          {t("cvs.sheetFailed")}
        </p>
      )}
    </div>
  );
}

/** The sheet's paper with nothing on it while its CV is read, or the line that says it failed. */
export function BlankSheet({ failed }: { readonly failed: boolean }) {
  const { t } = useTranslation();
  return (
    <div data-paper="" data-sheet="" aria-busy={!failed} className={PAPER}>
      {failed ? (
        <p className="px-6 py-5 text-small text-ink-muted">{t("cvs.sheetFailed")}</p>
      ) : null}
    </div>
  );
}
