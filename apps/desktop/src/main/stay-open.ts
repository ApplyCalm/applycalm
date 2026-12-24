// What closing the window does while phones can need the app (docs/ARCHITECTURE.md §8): it goes on
// without the window, and an icon opens it again or quits. Every other close quits, as ever. It
// never goes on where the icon cannot show, as nobody could reach it then.

export interface AppIcon {
  readonly remove: () => void;
}

export interface StayOptions {
  /** Whether Phone access is on now. */
  readonly needed: () => boolean;
  /** Whether this desktop shows icons at all. */
  readonly iconShows: () => Promise<boolean>;
  /** Tells the person once what closing does, and answers false when they would rather quit. */
  readonly agreed: () => Promise<boolean>;
  readonly showIcon: () => AppIcon;
  readonly hide: () => void;
  readonly quit: () => void;
  readonly failed: (error: unknown) => void;
}

export interface StayOpen {
  /** Hears that the window is about to close, and stops it when the app stays. */
  readonly closing: (event: { readonly preventDefault: () => void }) => void;
  /** Whether the app goes on without its window now. */
  readonly closed: () => boolean;
  /** The window is opened again, or stays open after all. */
  readonly opened: () => void;
  /** Phone access was turned on or off. With the window closed, Off quits. */
  readonly turned: () => void;
  /** The app quits, so its window closes for good. */
  readonly quitting: () => void;
}

export function stayOpen(options: StayOptions): StayOpen {
  let state: "open" | "closing" | "closed" | "quitting" = "open";
  let icon: AppIcon | undefined;
  /** Asked again after each wait, as the person can quit or open the window meanwhile. */
  const now = () => state;
  const putAway = async () => {
    const stays = (await options.iconShows()) && (await options.agreed()) && options.needed();
    if (now() === "quitting") return;
    if (!stays) {
      options.quit();
      return;
    }
    if (now() !== "closing") return;
    icon = options.showIcon();
    state = "closed";
    options.hide();
  };
  return {
    closing: (event) => {
      if (state === "quitting" || !options.needed()) return;
      event.preventDefault();
      if (state !== "open") return;
      state = "closing";
      putAway().catch((error: unknown) => {
        options.failed(error);
        options.quit();
      });
    },
    closed: () => state === "closed",
    opened: () => {
      if (state === "quitting") return;
      icon?.remove();
      icon = undefined;
      state = "open";
    },
    turned: () => {
      if (state === "closed" && !options.needed()) options.quit();
    },
    quitting: () => {
      state = "quitting";
    },
  };
}
