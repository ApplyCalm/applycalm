import { lazy, type RefObject, Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Dialog } from "@applycalm/ui";
import { PdfBox } from "./PdfBox.tsx";

// PDF.js is large, so it loads the first time a PDF opens, and no screen waits for it before.
const PdfViewer = lazy(async () => ({ default: (await import("./PdfViewer.tsx")).PdfViewer }));

/** Reads the PDF once the dialog opens, and shows it, or that it could not be read. */
function Body({ name, read }: { readonly name: string; readonly read: () => Promise<Uint8Array> }) {
  const [bytes, setBytes] = useState<Uint8Array | "failed" | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const load = async (): Promise<void> => {
      try {
        const pdf = await read();
        if (live) setBytes(pdf);
      } catch (error) {
        // The viewer says the PDF could not be shown. The cause goes to the console.
        console.error(error);
        if (live) setBytes("failed");
      }
    };
    void load();
    return () => {
      live = false;
    };
  }, [read]);
  if (bytes === undefined) return <PdfBox state="opening" />;
  if (bytes === "failed") return <PdfBox state="failed" />;
  return (
    <Suspense fallback={<PdfBox state="opening" />}>
      <PdfViewer bytes={bytes} name={name} />
    </Suspense>
  );
}

interface CvPdfDialogProps {
  readonly open: boolean;
  readonly onClose: (event: Event) => void;
  /** The file's name, which is the dialog's title. */
  readonly name: string;
  /** What the PDF is, when it is not the CV an application saved. */
  readonly about?: string;
  /** Reads the PDF's bytes. A caller keeps it the same function. */
  readonly read: () => Promise<Uint8Array>;
  readonly focusAfter?: RefObject<HTMLElement | null>;
}

/** The CV an application saved, as its PDF, in a dialog over the record, as T3 Code previews a file. */
export function CvPdfDialog({ open, onClose, name, about, read, focusAfter }: CvPdfDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={name}
      description={about ?? t("pdf.about")}
      footer={<Button onClick={(event) => onClose(event.nativeEvent)}>{t("pdf.close")}</Button>}
      {...(focusAfter === undefined ? {} : { focusAfter })}
    >
      <Body name={name} read={read} />
    </Dialog>
  );
}
