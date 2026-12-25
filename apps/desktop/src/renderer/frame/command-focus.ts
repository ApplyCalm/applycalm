// Where the keyboard goes once a menu or the palette has closed.
import { NAME_FIELD } from "@applycalm/ui";
import { COMPOSER_FIELD } from "../workspace/composer-send.ts";
import { SIDE_FIELD } from "../workspace/side-box.ts";
import { returnToRow } from "./JobActions.tsx";

/** What was picked: undefined for nothing, and `true` for a choice after which the row stays. */
export type Choice = "stay" | "leave" | "field" | true | undefined;

/** What takes the focus after `choice`, from the menu of the row at `anchor` or from the palette. */
export function focusAfter(anchor: HTMLElement | undefined, choice: Choice) {
  if (choice === "leave") return false;
  if (choice === "field") return document.querySelector<HTMLElement>(NAME_FIELD) ?? true;
  const settings = document.querySelector<HTMLElement>("[data-page-window]");
  if (settings) return settings;
  if (anchor && choice !== "stay" && anchor.getClientRects().length) return returnToRow(anchor);
  return (
    document.querySelector<HTMLElement>("[data-overlay] a") ??
    // An open side chat stands over the message box.
    document.getElementById(SIDE_FIELD) ??
    document.getElementById(COMPOSER_FIELD) ??
    document.querySelector<HTMLElement>("[data-part=sidebar-button]") ??
    true
  );
}
