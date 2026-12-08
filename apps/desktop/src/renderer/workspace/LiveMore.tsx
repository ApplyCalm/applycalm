// The browser's More menu, as T3 Code's preview has it, with Appearance for the look of the tab's
// pages. The page is a native view that lies over anything the app draws, so the menu opens over a
// still picture of the page while the view stands down (DESIGN.md, the browser pane).
import { Menu } from "@base-ui/react/menu";
import { ChevronRight, EllipsisVertical } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon, IconButton } from "@applycalm/ui";
import { Schema } from "effect";
import { type Look, LookSchema } from "../../shared/browser.ts";
import { latestMoves } from "../latest.ts";
import { type Choice, ChoiceItems, ITEM_CLASS } from "../settings/providers/CodexControls.tsx";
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

const POPUP =
  "min-w-48 rounded-card border border-line bg-raised p-1 text-ink shadow-menu outline-none";

// The menu's padding and border, so the first look lies on the line of the row that opened it.
const ROW_LINE = -5;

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
  readonly onTrouble: () => void;
}

/** The toolbar's last button and its menu. A chosen look closes it, so the live page shows the look. */
export function MoreMenu({ look, more, onTrouble }: MoreMenuProps) {
  const { t } = useTranslation();
  const looks: readonly Choice[] = [
    { value: "system", label: t("browser.lookSystem") },
    { value: "light", label: t("browser.lookLight") },
    { value: "dark", label: t("browser.lookDark") },
  ];
  return (
    <Menu.Root open={more.open} onOpenChange={more.setOpen}>
      <Menu.Trigger
        disabled={look === undefined}
        render={
          <IconButton
            icon={EllipsisVertical}
            name={t("browser.more")}
            className="data-popup-open:bg-sunken data-popup-open:text-ink"
          />
        }
      />
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" className="z-30">
          <Menu.Popup className={`mt-1 ${POPUP}`}>
            <Menu.SubmenuRoot>
              <Menu.SubmenuTrigger className={`${ITEM_CLASS} data-popup-open:bg-sunken`}>
                <span className="flex-1">{t("browser.appearance")}</span>
                <Icon icon={ChevronRight} pointing className="text-ink-muted" />
              </Menu.SubmenuTrigger>
              <Menu.Portal>
                <Menu.Positioner
                  side="inline-end"
                  align="start"
                  alignOffset={ROW_LINE}
                  className="z-30"
                >
                  <Menu.Popup className={POPUP}>
                    <Menu.RadioGroup
                      value={look}
                      onValueChange={(value: unknown) => {
                        if (!Schema.is(LookSchema)(value)) return;
                        void window.applycalm.setTabLook(value).catch(onTrouble);
                      }}
                    >
                      <ChoiceItems choices={looks} closeOnClick />
                    </Menu.RadioGroup>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.SubmenuRoot>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
