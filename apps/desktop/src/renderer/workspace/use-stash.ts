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
import {
  blockOf,
  deleteNow,
  fade,
  openNow,
  putNow,
  readIfMentioned,
  readNow,
  stashes,
  takeNow,
  undoNow,
} from "./stash-box.ts";

// As long as the sidebar offers to undo a change (frame/undo.ts).
const LASTS_MS = 5000;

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

/** Lets what the last step said and offered go after some seconds, or with this control. */
function useFading(application: string): void {
  const [{ said, deleted, undoFailed }] = useKept(stashes, application);
  useEffect(() => {
    if (said === undefined && (undoFailed || deleted.length === 0)) return undefined;
    const ends = setTimeout(() => fade(application), LASTS_MS);
    return () => clearTimeout(ends);
  }, [application, said, deleted, undoFailed]);
  useEffect(() => () => fade(application), [application]);
}

/** Whether this control is still drawn, as another application may be open once an answer comes. */
function useOnScreen(): () => boolean {
  const drawn = useRef(false);
  useEffect(() => {
    drawn.current = true;
    return () => {
      drawn.current = false;
    };
  }, []);
  return () => drawn.current;
}

/** The menu's opening and closing, and which way the keys go as it closes. */
function useMenuOpen() {
  const [open, setOpen] = useState(false);
  // Whether the keys go to the box as the menu closes, and not to the button that opened it.
  const toBox = useRef(false);
  const turn = (next: boolean, box: boolean) => {
    toBox.current = box;
    setOpen(next);
  };
  return {
    open,
    show: (fromBox: boolean) => turn(true, fromBox),
    leave: () => turn(false, true),
    close: () => setOpen(false),
    /** Answers whether the box takes the keys as the menu closes. */
    toBox: () => {
      if (!toBox.current) return false;
      focusFieldEnd();
      return true;
    },
  };
}

export function useStash(application: string) {
  const [state] = useKept(stashes, application);
  const [box] = useKept(boxes, application);
  // Drawn again as a file's read begins or ends, which `blockOf` asks about.
  useKept(reads, application);
  const { open, show, leave, close, toBox } = useMenuOpen();
  const onScreen = useOnScreen();
  const calls = window.applycalm;
  useEffect(() => {
    void readNow(application, calls);
    return calls.onJobChanged((changed) => {
      void readIfMentioned(application, changed, calls);
    });
  }, [application, calls]);

  const ask = (fromBox: boolean) => {
    void openNow(application, calls);
    show(fromBox);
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
      const taken = await takeNow(application, message, calls);
      if (!onScreen()) return;
      if (!taken) return show(true);
      flushSync(leave);
      focusFieldEnd();
    } catch (error) {
      show(true);
      throw error;
    }
  };
  useFading(application);
  useStashKey(application, { put, take, show: () => ask(true) });

  return {
    ...state,
    open,
    block: blockOf(application),
    takeBlock: takeBlock(box),
    /** The box holds something, so the menu offers to put it aside or says why it can't. */
    written: blockOf(application) !== "empty",
    onOpenChange: (next: boolean) => (next ? ask(false) : close()),
    toBox,
    put,
    take,
    readAgain: () => readNow(application, calls),
    drop: (message: StashedMessage) => deleteNow(application, message, calls),
    undo: () => undoNow(application, calls),
  };
}
export type StashMenuState = ReturnType<typeof useStash>;
