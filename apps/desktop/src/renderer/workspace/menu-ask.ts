// The provider whose models the person asked for in Settings. The message box of a new application
// opens its agent menu there, and picks nothing for them.
import { useEffect, useEffectEvent } from "react";
import { keptStore } from "./kept.ts";

/** The provider or its setup as the agent menu lists it (sources.ts), under one key. */
export const menuAsked = keptStore<string | undefined>(undefined, (source) => source === undefined);
export const ASKED = "new";

interface Asked {
  readonly opensAt?: string | undefined;
  readonly onOpened?: () => void;
  readonly settingsOpen?: boolean;
}

/** Opens the menu at the provider Settings asked for, once Settings no longer covers the box. */
export function useAsked(
  { opensAt, onOpened, settingsOpen }: Asked,
  browse: (source: string) => void,
  openWith: (letters: string) => void,
) {
  const open = useEffectEvent((source: string) => {
    browse(source);
    openWith("");
    onOpened?.();
  });
  useEffect(() => {
    if (opensAt !== undefined && settingsOpen !== true) open(opensAt);
  }, [opensAt, settingsOpen]);
}
