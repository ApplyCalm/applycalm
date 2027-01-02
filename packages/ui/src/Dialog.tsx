import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import type { ReactNode, RefObject } from "react";
import { measureEdges, useFade } from "./frame/fade.ts";
import { useInertBehind } from "./inert-behind.ts";

interface DialogProps {
  readonly open: boolean;
  /** Escape or a press outside it asks to close it. The owner of `open` decides. */
  readonly onClose: (event: Event) => void;
  readonly title: string;
  readonly description?: ReactNode;
  readonly children: ReactNode;
  /** Its buttons, at the end of its foot. */
  readonly footer: ReactNode;
  /** What takes the focus as it opens. Without it, the first control does. */
  readonly focusFirst?: RefObject<HTMLElement | null>;
  /** What takes the focus once it closes, when the control that opened it may be gone. */
  readonly focusAfter?: RefObject<HTMLElement | null>;
  /** The width of a question, for a dialog of one field. */
  readonly narrow?: boolean;
}

/**
 * Long content scrolls here, so the title and the buttons stay in the window, and fades at an edge
 * that hides more. It reaches the dialog's sides, as the scrolling would cut a focus ring or a row
 * that stands out there, and keeps the scroll bar's room in them.
 */
function Content({ children }: Pick<DialogProps, "children">) {
  const part = useFade("parts");
  return (
    <div
      ref={part}
      onScroll={(event) => measureEdges(event.currentTarget)}
      className="fades -mx-5 -my-1 flex min-h-0 flex-col gap-3 overflow-y-auto py-1 ps-5 pe-3.5 [scrollbar-gutter:stable] empty:hidden"
    >
      {children}
    </div>
  );
}

/**
 * A dialog of steps, as T3 Code's wizard: a title, what it is for, its content and its buttons.
 * It is drawn in the app, so it never takes the focus from another app (AGENTS.md, rule 1).
 */
export function Dialog(props: DialogProps) {
  const { hold, release } = useInertBehind();
  const { focusAfter } = props;
  return (
    <BaseDialog.Root
      open={props.open}
      onOpenChange={(next, details) => {
        if (!next) props.onClose(details.event);
      }}
    >
      <BaseDialog.Portal>
        {/* Base UI leaves the shade out of a dialog that another one opened, such as Settings. */}
        <BaseDialog.Backdrop
          forceRender
          data-part="dialog-shade"
          className="fixed inset-0 z-40 bg-(--shade)"
        />
        <BaseDialog.Popup
          ref={hold}
          initialFocus={props.focusFirst}
          // Runs on every close, as a press, Escape or the owner's own choice, before the focus moves.
          finalFocus={() => {
            release();
            return focusAfter?.current ?? true;
          }}
          // The wide size of T3 Code's wizard, which its add-account dialog takes.
          className={`fixed inset-0 z-50 m-auto flex h-fit max-h-[calc(100%-2rem)] w-full flex-col gap-3 rounded-card border border-line bg-raised p-5 text-ink shadow-menu outline-none ${props.narrow === true ? "max-w-md" : "max-w-3xl"}`}
        >
          <BaseDialog.Title className="text-heading font-medium wrap-anywhere">
            {props.title}
          </BaseDialog.Title>
          {props.description === undefined ? null : (
            <BaseDialog.Description className="text-body text-ink-muted">
              {props.description}
            </BaseDialog.Description>
          )}
          <Content>{props.children}</Content>
          <div className="mt-2 flex flex-wrap justify-end gap-2">{props.footer}</div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
