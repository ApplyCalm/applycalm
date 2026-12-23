// Copies an application's ID from its row's menu, and says so at the sidebar's foot for a moment,
// where T3 Code shows a toast.
import type { Said } from "@applycalm/ui";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

const SHOWN_MS = 2000;
let now: "copied" | "failed" | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const watch = (heard: () => void) => {
  listeners.add(heard);
  return () => listeners.delete(heard);
};

function say(next: typeof now): void {
  clearTimeout(timer);
  now = next;
  if (next !== undefined) timer = setTimeout(() => say(undefined), SHOWN_MS);
  for (const heard of listeners) heard();
}

export async function copyId(id: string): Promise<void> {
  try {
    await window.applycalm.copyText(id);
    say("copied");
  } catch (error) {
    console.error(error);
    say("failed");
  }
}

/** What came of the last copy, for as long as the sidebar says it. */
export function useCopiedId(): Said | undefined {
  const { t } = useTranslation();
  const state = useSyncExternalStore(watch, () => now);
  if (state === undefined) return undefined;
  const failed = state === "failed";
  return { text: failed ? t("commands.idNotCopied") : t("commands.idCopied"), failed };
}
