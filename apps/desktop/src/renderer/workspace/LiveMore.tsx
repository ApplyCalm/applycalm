// The browser's More menu, as T3 Code's preview has it, with Appearance for the look of the tab's
// pages, and a search box over its choices, as every dropdown has (owner, 2026-12-14). The page is
// a native view that lies over anything the app draws, so the menu opens over a still picture of
// the page while the view stands down (DESIGN.md, the browser pane).
import { EllipsisVertical } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconButton, type PickerChoice, type PickerGroup, SearchPicker } from "@applycalm/ui";
import { Schema } from "effect";
import { type Look, LookSchema, type TabState } from "../../shared/browser.ts";
import { useFindInMenu } from "../find/FindHere.tsx";
import { latestMoves } from "../latest.ts";
import { pickerWords } from "../picker-words.ts";
import { chordLabel, FIND, onMac } from "../shortcuts.ts";
import {
  CLOSED,
  closed,
  covers,
  HOLD_MS,
  opened,
  placedBack,
  pressed,
  released,
  stillFor,
} from "./more-menu.ts";

export interface More {
  readonly open: boolean;
  /** The page as it was drawn when the menu opened, as an image's address, or none. */
  readonly still: string | undefined;
  /** The native view stands down: under the open menu, and for the hold after a press closed it. */
  readonly away: boolean;
  /** Opens the menu, or closes it by `details`' event. */
  readonly setOpen: (open: boolean, details?: { readonly event: Event }) => void;
  /** The native view lies over the page again, so the picture under it is dropped. */
  readonly onPlaced: () => void;
}

/**
 * A picture of the page, decoded so it draws at once, or none when the tab has none to give. It
 * may show what the person typed, so it stays in this page's memory and goes nowhere else.
 */
async function pictured(): Promise<string | undefined> {
  const picture = await window.applycalm.pictureTab();
  if (picture === undefined) return undefined;
  const still = `data:image/png;base64,${picture}`;
  const image = new Image();
  image.src = still;
  await image.decode();
  return still;
}

/**
 * The menu's state. `placed` says the native view is on the page, so there is something to
 * picture, and `tab` names the page it shows, so a picture of a page since left is dropped.
 */
export function useMore(placed: boolean, tab: string, onTrouble: () => void): More {
  const [more, setMore] = useState(CLOSED);
  // Only the newest press on More opens the menu, and none after the pane left.
  const [asks] = useState(latestMoves);
  useEffect(() => asks.shown, [asks]);
  if (more.still !== undefined && more.still.tab !== tab) setMore({ ...more, still: undefined });
  // With no view to come back over it, nothing is held once the menu closes.
  if (!placed && !more.open && more !== CLOSED) setMore(CLOSED);
  useEffect(() => {
    if (!more.held) return undefined;
    const hold = setTimeout(() => setMore(released), HOLD_MS);
    return () => clearTimeout(hold);
  }, [more.held]);
  const setOpen = useCallback(
    (open: boolean, details?: { readonly event: Event }) => {
      const leads = asks.begin();
      if (!open) {
        setMore((now) => closed(now, pressed(details?.event)));
        return;
      }
      const ask = async () => {
        const src = placed ? await pictured() : undefined;
        if (leads()) setMore(opened(src === undefined ? undefined : { src, tab }));
      };
      // A picture that failed shows as the browser's trouble, as a failed Back does, and no menu opens.
      ask().catch(onTrouble);
    },
    [asks, placed, tab, onTrouble],
  );
  const onPlaced = useCallback(() => setMore(placedBack), []);
  return { open: more.open, still: stillFor(more, tab), away: covers(more), setOpen, onPlaced };
}

interface MoreMenuProps {
  /** The look of the tab's pages, or undefined before a page opens, when no tab is there to change. */
  readonly look: Look | undefined;
  readonly more: More;
  /** Opens find on page, which takes the keys. With no page on show there is nothing to search. */
  readonly onFind: (() => void) | undefined;
  /** The page it offers Find jobs here for, beside an application, whose toolbar has little room. */
  readonly reads?: TabState | undefined;
  /** The browser profiles to pick from, once there is more than one. */
  readonly profiles?: readonly PickerGroup[];
  readonly onTrouble: () => void;
}

/**
 * The toolbar's last button and its menu: Find on page while a page is on show, then Appearance and
 * the browser profile. A chosen look closes it, so the live page shows the look.
 */
export function MoreMenu(props: MoreMenuProps) {
  const { look, more, onFind, reads, profiles = [], onTrouble } = props;
  const { t } = useTranslation();
  const jobs = useFindInMenu({ state: reads, list: undefined });
  // The page behind the list is inert until the list has closed, so the find bar opens then.
  const finds = useRef(false);
  const keys = { ctrl: t("frame.keyCtrl"), shift: t("frame.keyShift") };
  const find: PickerChoice = {
    value: "find",
    label: t("browser.find"),
    note: chordLabel(FIND, onMac(), keys),
  };
  const finding = {
    choices: [find],
    selected: null,
    onPick: () => {
      finds.current = true;
    },
  };
  const looks: readonly PickerChoice[] = [
    { value: "system", label: t("browser.lookSystem") },
    { value: "light", label: t("browser.lookLight") },
    { value: "dark", label: t("browser.lookDark") },
  ];
  const onPick = (value: string) => {
    if (!Schema.is(LookSchema)(value)) return;
    void window.applycalm.setTabLook(value).catch(onTrouble);
  };
  return (
    <SearchPicker
      part="more"
      label={t("browser.more")}
      triggerClass="data-popup-open:bg-lit data-popup-open:text-ink"
      render={<IconButton icon={EllipsisVertical} name={t("browser.more")} />}
      disabled={look === undefined && profiles.length === 0}
      open={more.open}
      onOpenChange={more.setOpen}
      groups={[
        ...(onFind === undefined ? [] : [finding]),
        ...jobs,
        ...(look === undefined
          ? []
          : [{ label: t("browser.appearance"), choices: looks, selected: look, onPick }]),
        ...profiles,
      ]}
      takesFocus={() => {
        const asked = finds.current;
        finds.current = false;
        // The page can fail while the list is open, and More then keeps the keys.
        if (!asked || onFind === undefined) return false;
        onFind();
        return true;
      }}
      words={pickerWords(t)}
      side="bottom"
      align="end"
      popupClass="min-w-48"
    />
  );
}
