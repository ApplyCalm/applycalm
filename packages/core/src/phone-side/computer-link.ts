import type { LinkView, PhoneLink } from "./phone-link.ts";

/**
 * What an application needs of the connection. A phone's app has the connection itself, and the page
 * of the desktop app reaches the one that its main process keeps.
 */
export interface ComputerLink extends Pick<
  PhoneLink,
  "isOpen" | "listen" | "onMessage" | "ask" | "outdated"
> {
  readonly view: () => Pick<LinkView, "state">;
}
