import { createContext } from "react";

/**
 * The address of the page the app draws. A window such as Settings takes the window's address,
 * so the page behind it reads and moves its own address here instead.
 */
export interface PageAddress {
  readonly current: () => string;
  readonly go: (address: string) => void;
}

/** The window's own address, for a page that no window covers. */
export const WINDOW_ADDRESS: PageAddress = {
  current: () => location.hash,
  go: (address) => {
    location.hash = address;
  },
};

export const PageAddressContext = createContext<PageAddress>(WINDOW_ADDRESS);
