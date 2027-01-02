import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { NewCv } from "../../jobs/new-cv.ts";
import { pickFile } from "../../native/pick-file.ts";

/** The phone's own box for picking a file, which opens once however often it is asked for. */
export function usePickNew(open: NewCv) {
  const { t } = useTranslation();
  const openedRef = useRef(false);
  const [picking, setPicking] = useState(false);
  const pick = async () => {
    // A second press can come before the button is off.
    if (openedRef.current) return;
    openedRef.current = true;
    setPicking(true);
    const picked = await pickFile(t("cvs.file.unnamed")).catch(() => "unread" as const);
    openedRef.current = false;
    setPicking(false);
    if (picked !== "closed") await open.give(picked);
  };
  return { picking, pick };
}
