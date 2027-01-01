// One step of adding a phone or a computer, as a dialog of its own.
import { Dialog } from "@applycalm/ui";
import type { ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";

interface StepDialogProps {
  readonly title: string;
  readonly description: string;
  readonly footer: ReactNode;
  /** The person's last press here did not work. */
  readonly failed?: boolean;
  readonly focusFirst?: RefObject<HTMLButtonElement | null>;
  readonly focusAfter: RefObject<HTMLButtonElement | null>;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}

export function StepDialog({ description, failed = false, children, ...dialog }: StepDialogProps) {
  const { t } = useTranslation();
  // A code can end while the panel is open, so a screen reader hears the change.
  const said = <span role="status">{description}</span>;
  return (
    <Dialog open narrow description={said} {...dialog}>
      {children}
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.phones.failed")}
        </p>
      ) : null}
    </Dialog>
  );
}

/** The six digits both devices show, in two halves that are easy to compare. */
export const SixDigits = ({ digits }: { readonly digits: string }) => (
  <bdi dir="ltr" data-part="phone-digits" className="tabular-nums">
    {digits.slice(0, 3)}
    <span className="ms-2">{digits.slice(3)}</span>
  </bdi>
);
