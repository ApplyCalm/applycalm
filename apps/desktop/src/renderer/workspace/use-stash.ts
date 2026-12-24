// The menu of messages put aside, and T3 Code's mod+S in the message box: it puts the message
// aside, and in an empty box it takes back the only one or opens the menu (useComposerStash.ts).
import type { StashedMessage } from "@applycalm/core/stashed-message";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { heldOrComposing, onMac, pressedChord, STASH } from "../shortcuts.ts";
import { boxes, reads } from "./box-draft.ts";
import { COMPOSER_FIELD } from "./composer-send.ts";
import { focusFieldEnd } from "./field-end.ts";
import { useKept } from "./kept.ts";
import { takeBlock } from "./stash.ts";
import { blockOf, dropNow, putNow, readNow, stashes, takeNow } from "./stash-box.ts";

interface Steps {
  readonly put: () => Promise<void>;
  readonly take: (message: StashedMessage) => Promise<void>;
  /** Opens the menu, which says why the message cannot go, or offers what is there. */
  readonly show: () => void;
}

/** Hears mod+S while the message box has the keys. */
function useStashKey(application: string, { put, take, show }: Steps): void {
  const press = useRef((_event: KeyboardEvent): void => undefined);
  useEffect(() => {
    press.current = (event) => {
      if (!pressedChord(event, onMac(), STASH) || heldOrComposing(event)) return;
      if (!(event.target instanceof HTMLElement) || event.target.id !== COMPOSER_FIELD) return;
      event.preventDefault();
      const [only, ...others] = stashes.get(application).held;
      const block = blockOf(application);
      if (block === undefined) void put();
      else if (block === "empty" && only && others.length === 0) void take(only);
      else show();
    };
  });
  useEffect(() => {
    const heard = (event: KeyboardEvent) => press.current(event);
    addEventListener("keydown", heard);
    return () => removeEventListener("keydown", heard);
  }, []);
}

export function useStash(application: string) {
  const [state] = useKept(stashes, application);
  const [box] = useKept(boxes, application);
  // Drawn again as a file's read begins or ends, which `blockOf` asks about.
  useKept(reads, application);
  const [open, setOpen] = useState(false);
  // Whether the keys go to the box as the menu closes, and not to the button that opened it.
  const toBox = useRef(false);
  const calls = window.applycalm;
  useEffect(() => {
    void readNow(application, calls);
  }, [application, calls]);

  const show = (fromBox: boolean) => {
    toBox.current = fromBox;
    if (stashes.get(application).problem === "read") void readNow(application, calls);
    setOpen(true);
  };
  const leave = () => {
    toBox.current = true;
    setOpen(false);
  };
  const put = async () => {
    try {
      if (await putNow(application, calls)) leave();
    } catch (error) {
      show(true);
      throw error;
    }
  };
  const take = async (message: StashedMessage) => {
    try {
      if (await takeNow(application, message, calls)) {
        flushSync(leave);
        focusFieldEnd();
      } else show(true);
    } catch (error) {
      show(true);
      throw error;
    }
  };
  useStashKey(application, { put, take, show: () => show(true) });

  return {
    ...state,
    open,
    block: blockOf(application),
    takeBlock: takeBlock(box),
    /** The box holds something, so the menu offers to put it aside or says why it can't. */
    written: blockOf(application) !== "empty",
    onOpenChange: (next: boolean) => (next ? show(false) : setOpen(false)),
    /** Answers whether the box takes the keys as the menu closes. */
    toBox: () => {
      if (!toBox.current) return false;
      focusFieldEnd();
      return true;
    },
    put,
    take,
    drop: (message: StashedMessage) => dropNow(application, message.id, calls),
  };
}
export type StashMenuState = ReturnType<typeof useStash>;
