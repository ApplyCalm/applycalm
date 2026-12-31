// A tab as a phone hears of it, so all of them fit one message, however many are open.
import type { BrowserState } from "@applycalm/core/phone-link/messages";

/** More of a title and an address than a phone shows. A page can make either of any length. */
const TITLE_LONGEST = 500;
const ADDRESS_LONGEST = 2000;

export const shortened = (tab: BrowserState["tabs"][number]): typeof tab => ({
  ...tab,
  title: tab.title.slice(0, TITLE_LONGEST),
  address: tab.address.slice(0, ADDRESS_LONGEST),
});
