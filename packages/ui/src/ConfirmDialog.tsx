import { AlertDialog } from "@base-ui/react/alert-dialog";
import { type ReactNode, useCallback, useRef } from "react";
import { Button } from "./Button.tsx";

interface ConfirmDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  /** What the action changes, which the person reads before they choose. */
  readonly children: ReactNode;
  /** The action's word, such as "Remove", on the button that does it. */
  readonly confirm: string;
  /** The word that leaves everything as it was, such as "Keep". */
  readonly cancel: string;
  readonly onConfirm: () => void;
}

const nothing = (): void => undefined;

/**
 * Makes the page behind the dialog inert while it shows, so nothing there takes the focus or is
 * read aloud. Base UI only hides it from screen readers. Answers with the release, which runs
 * before the dialog closes, so the focus can go back to what opened it.
 */
function useInertBehind() {
  const release = useRef(nothing);
  const hold = useCallback((shown: HTMLElement | null) => {
    if (shown === null) return undefined;
    const behind = [...document.body.children].filter(
      (part): part is HTMLElement =>
        part instanceof HTMLElement && !part.contains(shown) && !part.inert,
    );
    for (const part of behind) part.inert = true;
    release.current = () => {
      for (const part of behind) part.inert = false;
      release.current = nothing;
    };
    return () => release.current();
  }, []);
  return { hold, release: () => release.current() };
}

/**
 * Asks before an action that cannot be taken back. It is drawn in the app, so it never takes the
 * focus from another app as a system dialog would (AGENTS.md, rule 1).
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  children,
  confirm,
  cancel,
  onConfirm,
}: ConfirmDialogProps) {
  const { hold, release } = useInertBehind();
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) release();
        onOpenChange(next);
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-(--shade)" />
        <AlertDialog.Popup
          ref={hold}
          className="fixed inset-0 z-50 m-auto flex h-fit max-h-full w-full max-w-md flex-col gap-3 rounded-card border border-line bg-raised p-5 text-ink shadow-menu outline-none"
        >
          <AlertDialog.Title className="text-heading font-medium">{title}</AlertDialog.Title>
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
              kind="danger"
              onClick={() => {
                release();
                onConfirm();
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
