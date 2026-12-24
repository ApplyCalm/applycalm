// What a message to an application may mention, read as the person goes to the box and again as the
// "@" menu opens, so its rows are there at once and a new application is among them.
import type { Mention } from "@applycalm/core/mentions";
import { useEffect, useState } from "react";

interface Read {
  readonly of: string;
  readonly offered: readonly Mention[];
  readonly failed: boolean;
}

const NONE: readonly Mention[] = [];

export function useOfferedMentions(
  application: string | undefined,
  focused: boolean,
  open: boolean,
): Pick<Read, "offered" | "failed"> {
  const [last, setLast] = useState<Read>();
  useEffect(() => {
    if (application === undefined || !(focused || open)) return undefined;
    let over = false;
    const keep = (offered: readonly Mention[], failed: boolean) => {
      if (!over) setLast({ of: application, offered, failed });
    };
    const read = async () => {
      try {
        keep(await window.applycalm.offeredMentions(application), false);
      } catch (error) {
        // The menu says so, and the failure rises to the page's console.
        keep(NONE, true);
        throw error;
      }
    };
    void read();
    return () => {
      over = true;
    };
  }, [application, focused, open]);
  return application !== undefined && last?.of === application
    ? last
    : { offered: NONE, failed: false };
}
