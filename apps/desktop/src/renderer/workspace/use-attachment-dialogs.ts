import { useEffect, useReducer, useState } from "react";
import { attachmentDialog } from "./folder-files.ts";
import { HOLD_MS, pressed } from "./more-menu.ts";

/** The one dialog of attachments open now: the folder's files, or the preview of a file. */
export function useAttachmentDialogs() {
  const [dialog, open] = useReducer(attachmentDialog, undefined);
  const [press, hold] = useState<Event>();
  // A second click on Close or the backdrop must not reach the employer's form.
  useEffect(() => {
    if (!press) return undefined;
    const timer = setTimeout(() => hold(undefined), HOLD_MS);
    return () => clearTimeout(timer);
  }, [press]);
  const close = (event: Event) => {
    if (pressed(event)) hold(event);
    open(undefined);
  };
  return {
    shown: dialog && !("picked" in dialog) ? dialog : undefined,
    picker: { source: dialog && "picked" in dialog ? dialog : undefined, choose: open, close },
    covered: dialog !== undefined || press !== undefined,
    open,
    close,
  };
}
