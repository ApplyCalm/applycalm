// The outline of the field a person points at, drawn over the page by Chromium's debugger, as T3
// Code outlines what its picker is over. Nothing goes into the page, so it cannot tell.
import type { WebContents } from "electron";
import { relayHolds } from "./look.ts";

/** A box of the tab's page, in the pixels the page's view has in the window. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A colour's parts, each from 0 to 255. */
export interface Colour {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/** What Chromium is told to outline `box`, on a display that draws `scale` dots a pixel. */
export function outlineOf(box: Box, colour: Colour, scale: number) {
  // The overlay draws its own numbers in the display's dots.
  const [x, y, width, height] = [box.x, box.y, box.width, box.height].map((each) =>
    Math.round(each / scale),
  );
  return {
    x,
    y,
    width,
    height,
    color: { ...colour, a: 0.1 },
    outlineColor: { ...colour, a: 1 },
  };
}

export interface Outline {
  /** Outlines `box`, or nothing. */
  readonly show: (box: Box | undefined, scale: number) => Promise<void>;
  readonly stop: () => Promise<void>;
}

/** Outlines a box of `page` in `colour`, through the debugger the agent's reader holds. */
export function outlineOn(page: WebContents, colour: Colour): Outline {
  let on = false;
  const send = (method: string, params?: object) => page.debugger.sendCommand(method, params);
  const holds = () => !page.isDestroyed() && relayHolds(page);
  return {
    show: async (box, scale) => {
      // With no reader connected there is nothing drawn, as the overlay ends with its session.
      if (!holds()) {
        on = false;
        return;
      }
      if (box === undefined) {
        if (on) await send("Overlay.hideHighlight");
        return;
      }
      if (!on) {
        await send("DOM.enable");
        await send("Overlay.enable");
        on = true;
      }
      await send("Overlay.highlightRect", outlineOf(box, colour, scale));
    },
    stop: async () => {
      if (!on || !holds()) return;
      on = false;
      await send("Overlay.hideHighlight");
      await send("Overlay.disable");
      await send("DOM.disable");
    },
  };
}
