// The shortcuts heard on every page beside the sidebar's, the palette's and a new application's:
// T3 Code's thread, settings, address and F6 shortcuts (keybindings.ts). A menu or a dialog keeps
// the keys while it is open.
import { useEffect, useEffectEvent } from "react";
import type { KeyPress } from "../../shared/chords.ts";
import {
  ADDRESS,
  heldOrComposing,
  NEW_TAB,
  NEXT_APPLICATION,
  numberPressed,
  onMac,
  partStep,
  popupOverApp,
  pressedChord,
  PREVIOUS_APPLICATION,
  SETTINGS,
  USAGE,
} from "../shortcuts.ts";
import { movePart, rememberFocus } from "./parts.ts";

interface Places {
  /** What starts each address: "#" in the app, "#preview/" on a preview page. */
  readonly base: string;
  /** The sidebar's applications, in its order. */
  readonly rows: readonly { readonly id: string; readonly href: string }[];
  readonly openId: string | undefined;
}

/** T3 Code's thread before or after the open one, which stops at the ends of the list. */
function beside({ rows, openId }: Places, step: 1 | -1): string | undefined {
  const open = rows.findIndex((row) => row.id === openId);
  if (open === -1) return rows.at(step === 1 ? 0 : -1)?.href;
  return rows[open + step]?.href;
}

/** The address a press goes to, or undefined when it goes nowhere. */
export function addressOf(press: KeyPress, mac: boolean, places: Places): string | undefined {
  if (pressedChord(press, mac, SETTINGS)) return `${places.base}settings`;
  if (pressedChord(press, mac, USAGE)) return `${places.base}settings/usage`;
  if (pressedChord(press, mac, PREVIOUS_APPLICATION)) return beside(places, -1);
  if (pressedChord(press, mac, NEXT_APPLICATION)) return beside(places, 1);
  const number = numberPressed(press, mac);
  return number === undefined ? undefined : places.rows[number - 1]?.href;
}

/** Puts the keys in the browser's address, with the whole of it selected. */
function toAddress(): boolean {
  const field = document.querySelector<HTMLInputElement>(
    "[data-part=browser] input[inputmode=url]",
  );
  if (field === null || field.closest("[inert]") !== null) return false;
  field.focus();
  field.select();
  return true;
}

/** Presses the plus after the browser's tabs, which opens one or says why it can't. */
function toNewTab(): boolean {
  const plus = document.querySelector<HTMLElement>("[data-part=browser] [data-part=new-tab]");
  if (plus === null || plus.closest("[inert]") !== null) return false;
  plus.click();
  return true;
}

const settingsShown = (): boolean => document.querySelector("[data-page-window]") !== null;

// The presses the main process took from the browser's page.
const inPage = new WeakSet<Event>();

export function useAppKeys(places: Places): void {
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (heldOrComposing(event) || event.defaultPrevented || popupOverApp()) return;
    const mac = onMac();
    const step = partStep(event, mac);
    if (step !== undefined) {
      event.preventDefault();
      void movePart(step, inPage.has(event));
      return;
    }
    const address = addressOf(event, mac, places);
    // Settings stays on the section the person reads.
    const reading = pressedChord(event, mac, SETTINGS) && settingsShown();
    if (address !== undefined && !reading) location.hash = address;
    const inBrowser =
      (pressedChord(event, mac, ADDRESS) && toAddress()) ||
      (pressedChord(event, mac, NEW_TAB) && toNewTab());
    if (address !== undefined || inBrowser) event.preventDefault();
  });
  useEffect(() => {
    addEventListener("keydown", press);
    addEventListener("focusin", rememberFocus);
    // A press in the page works here as one made here, so each shortcut has one listener.
    const stop = window.applycalm.onPageKey((taken) => {
      const event = new KeyboardEvent("keydown", { ...taken, bubbles: true, cancelable: true });
      inPage.add(event);
      document.body.dispatchEvent(event);
    });
    return () => {
      removeEventListener("keydown", press);
      removeEventListener("focusin", rememberFocus);
      stop();
    };
  }, []);
}
