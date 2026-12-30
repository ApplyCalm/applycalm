// What closing the window does while phones can need the app, or once the person chose in Settings
// that the app goes on (docs/ARCHITECTURE.md §8): it goes on without the window, and an icon opens
// it again or quits. Every other close quits. It never goes on where the icon cannot show, as
// nobody could reach it then.

export interface AppIcon {
  readonly remove: () => void;
}

export interface StayOptions {
  /** Whether the app goes on without its window now. */
  readonly needed: () => boolean;
  /** Whether this desktop shows icons at all. */
  readonly iconShows: () => Promise<boolean>;
  /** Tells the person once what closing does, and answers false when they would rather quit. */
  readonly agreed: () => Promise<boolean>;
  readonly showIcon: () => AppIcon;
  /** Hides the window, and gives how to call that off while it still leaves the full screen. */
  readonly hide: () => () => void;
  readonly quit: () => void;
  readonly failed: (error: unknown) => void;
}

export interface StayOpen {
  /** Hears that the window is about to close, and stops it when the app stays. */
  readonly closing: (event: { readonly preventDefault: () => void }) => void;
  /** Whether the app goes on without its window now. */
  readonly closed: () => boolean;
  /** The window is asked for, which opens it again or calls a close off. The box's answer counts. */
  readonly opened: () => void;
  /** Phone access was turned on or off. With the window closed, Off quits unless `needed`. */
  readonly turned: () => void;
  /** The app quits, so its window closes for good. */
  readonly quitting: () => void;
}

/**
 * Asks at each close until the person has once agreed. Their answer counts at once and until the
 * app quits. Keeping it for the next start goes on meanwhile, as the window can be asked for then.
 */
export function untilAgreed(
  kept: () => boolean,
  ask: () => Promise<boolean>,
  keep: () => Promise<unknown>,
): () => Promise<boolean> {
  let agreed = false;
  return async () => {
    if (agreed || kept()) return true;
    agreed = await ask();
    if (agreed) void keep();
    return agreed;
  };
}

export function stayOpen(options: StayOptions): StayOpen {
  let state: "open" | "closing" | "asking" | "closed" | "quitting" = "open";
  /** Takes the icon away and calls off a hiding still to come. */
  let bringBack: (() => void) | undefined;
  /** Asked again after each wait, as the person can quit or open the window meanwhile. */
  const now = () => state;
  /** Counts the closes, as one called off can hear of the icon after the next has begun. */
  let closes = 0;
  /** Quits. The quit may ask first and end in a no, so the next close starts afresh. */
  const leave = () => {
    state = "open";
    options.quit();
  };
  const putAway = async () => {
    closes += 1;
    const close = closes;
    const shows = await options.iconShows();
    if (now() !== "closing" || close !== closes) return;
    if (!shows || !options.needed()) {
      leave();
      return;
    }
    state = "asking";
    const stays = await options.agreed();
    if (now() === "quitting") return;
    if (!stays || !options.needed()) {
      leave();
      return;
    }
    const icon = options.showIcon();
    state = "closed";
    const stopHiding = options.hide();
    bringBack = () => {
      icon.remove();
      stopHiding();
    };
  };
  return {
    closing: (event) => {
      if (state === "quitting" || !options.needed()) return;
      event.preventDefault();
      if (state !== "open") return;
      state = "closing";
      putAway().catch((error: unknown) => {
        options.failed(error);
        leave();
      });
    },
    closed: () => state === "closed",
    opened: () => {
      if (state === "quitting" || state === "asking") return;
      bringBack?.();
      bringBack = undefined;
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
