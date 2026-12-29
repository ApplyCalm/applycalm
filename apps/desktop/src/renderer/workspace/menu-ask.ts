// What opens the agent menu besides its button: the provider whose models the person asked for in
// Settings, at which the box of a new application opens it, and /model in its own box. Neither picks.
import { createContext, use, useCallback, useEffect, useEffectEvent, useRef } from "react";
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

/** Opens the menu, which gives the keys back to `field` once it closes. */
type OpenFrom = (field: HTMLElement | null) => void;

/** Where the agent menu in a message box's foot says how the box opens it. */
export const OpenedByBoxContext = createContext<((open: OpenFrom) => () => void) | undefined>(
  undefined,
);

export type MenuInFoot = ReturnType<typeof useMenuInFoot>;

/** The box's side: what its foot hands the menu, and what opens the menu that took it. */
export function useMenuInFoot() {
  const menu = useRef<OpenFrom>(undefined);
  const take = useCallback((open: OpenFrom) => {
    menu.current = open;
    return () => {
      menu.current = undefined;
    };
  }, []);
  return { take, open: (field: HTMLElement | null) => menu.current?.(field) };
}

/**
 * The menu's side: lets the box it stands in open it with `open`. Returns what a close gives the keys
 * to, once: the field whose command opened it, or true for the menu's own button.
 */
export function useOpenedByBox(open: () => void) {
  const take = use(OpenedByBoxContext);
  const from = useRef<HTMLElement>(null);
  const opened = useEffectEvent((field: HTMLElement | null) => {
    from.current = field;
    open();
  });
  useEffect(() => take?.((field) => opened(field)), [take]);
  return useCallback(() => {
    const field = from.current;
    from.current = null;
    return field ?? true;
  }, []);
}
