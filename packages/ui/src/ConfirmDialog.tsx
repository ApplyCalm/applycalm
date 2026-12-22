import { AlertDialog } from "@base-ui/react/alert-dialog";
import type { ReactNode } from "react";
import { Button, type ButtonKind } from "./Button.tsx";
import { useInertBehind } from "./inert-behind.ts";

interface ConfirmDialogProps {
  readonly open: boolean;
  readonly finalFocus?: () => HTMLElement | boolean;
  readonly onOpenChange: (open: boolean, event: Event) => void;
  readonly title: string;
  /** What the action changes, which the person reads before they choose. */
  readonly children: ReactNode;
  /** The action's word, such as "Remove", on the button that does it. */
  readonly confirm: string;
  /** The look of that button: "main" when nothing is removed. */
  readonly confirmKind?: Extract<ButtonKind, "danger" | "main">;
  /** The word that leaves everything as it was, such as "Keep". */
  readonly cancel: string;
  readonly onConfirm: (event: MouseEvent) => void;
}

/**
 * Asks before an action the person should read about first, such as one that cannot be taken back.
 * It is drawn in the app, so it never takes the focus from another app as a system dialog would
 * (AGENTS.md, rule 1).
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  finalFocus,
  title,
  children,
  confirm,
  confirmKind = "danger",
  cancel,
  onConfirm,
}: ConfirmDialogProps) {
  const { hold, release } = useInertBehind();
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next, details) => {
        if (!next) release();
        onOpenChange(next, details.event);
      }}
    >
      <AlertDialog.Portal>
        {/* Base UI leaves the shade out of a dialog that another one opened, such as Settings. */}
        <AlertDialog.Backdrop
          forceRender
          data-part="confirm-shade"
          className="fixed inset-0 z-40 bg-(--shade)"
        />
        <AlertDialog.Popup
          ref={hold}
          finalFocus={finalFocus}
          className="fixed inset-0 z-50 m-auto flex h-fit max-h-full w-full max-w-md flex-col gap-3 rounded-card border border-line bg-raised p-5 text-ink shadow-menu outline-none"
        >
          <AlertDialog.Title className="text-heading font-medium wrap-anywhere">
            {title}
          </AlertDialog.Title>
          {/* A long list scrolls here, so the title and both actions stay in the window. */}
          <AlertDialog.Description
            render={<div />}
            className="flex min-h-0 flex-col gap-3 overflow-y-auto text-body"
          >
            {children}
          </AlertDialog.Description>
          <div className="mt-2 flex justify-end gap-2">
            <AlertDialog.Close render={<Button />}>{cancel}</AlertDialog.Close>
            <Button
              kind={confirmKind}
              onClick={(event) => {
                if (event.detail > 1) return;
                release();
                onConfirm(event.nativeEvent);
              }}
            >
              {confirm}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
