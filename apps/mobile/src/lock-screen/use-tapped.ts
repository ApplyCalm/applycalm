import { useEffect, useRef, useState } from "react";
import { barsDrawn } from "../native/direction.ts";
import { useLink } from "../use.ts";
import type { Tap } from "@applycalm/core/phone-link/app-address";

/**
 * Takes each tap outside the app, on the lock screen or a notification, and opens once what it
 * shows. The tap can have started the app, which reads first whether it knows a computer.
 */
export function useTapped(opens: (tap: Tap) => void): (shows: Tap | undefined) => void {
  const { state } = useLink();
  const [tapped, setTapped] = useState<{ readonly shows: Tap | undefined }>();
  const [hears] = useState(() => (shows: Tap | undefined) => setTapped({ shows }));
  const done = useRef(tapped);
  useEffect(() => {
    if (state === "starting" || done.current === tapped) return;
    done.current = tapped;
    const shows = state === "paired" ? tapped?.shows : undefined;
    // Drawn in one go with the first screens, the Back arrow of an iPhone points the wrong way.
    if (shows !== undefined) void barsDrawn().then(() => opens(shows));
  }, [state, tapped, opens]);
  return hears;
}
