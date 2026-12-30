// The outline of the field a person points at, drawn over the page by Chromium's debugger, as T3
// Code outlines what its picker is over. Nothing goes into the page, so it cannot tell.
import type { WebContents } from "electron";
import { takingTurns } from "./aside.ts";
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
  /** Ends the outline at once, also one still on its way. */
  readonly stop: () => Promise<void>;
}

interface Drawing {
  readonly hide: () => Promise<void>;
  readonly again: () => Promise<void>;
}

// What is drawn over a page, and how many pictures of it are being taken with nothing drawn.
const drawings = new WeakMap<WebContents, Drawing>();
const pictures = new WeakMap<WebContents, number>();

/** Runs `take` with no outline over `page`, so a picture kept of it shows the page alone. */
export async function withoutOutline<A>(page: WebContents, take: () => Promise<A>): Promise<A> {
  pictures.set(page, (pictures.get(page) ?? 0) + 1);
  try {
    await drawings.get(page)?.hide();
    return await take();
  } finally {
    pictures.set(page, (pictures.get(page) ?? 1) - 1);
    void drawings.get(page)?.again();
  }
}

/**
 * Sends `page` the debugger's commands, one job after another. Whatever takes the debugger away
 * takes the drawing with it, so a command it cuts off is done. Any other failure rises.
 */
function drawingOn(page: WebContents) {
  const inTurn = takingTurns();
  const debuggee = page.debugger;
  let sessions = 0;
  let on = false;
  const left = () => {
    sessions += 1;
    on = false;
  };
  debuggee.on("detach", left);
  const send = (method: string, params?: object) => debuggee.sendCommand(method, params);
  return {
    isOn: () => on,
    turnOn: async () => {
      if (on) return;
      await send("DOM.enable");
      await send("Overlay.enable");
      on = true;
    },
    turnOff: async () => {
      on = false;
      await send("Overlay.hideHighlight");
      await send("Overlay.disable");
      await send("DOM.disable");
    },
    send,
    run: (job: () => Promise<void>) =>
      inTurn(async () => {
        // With no reader connected nothing is drawn, as the overlay ends with its session.
        if (page.isDestroyed() || !relayHolds(page)) return;
        const session = sessions;
        try {
          await job();
        } catch (cause) {
          const gone = page.isDestroyed() || page.isCrashed() || !debuggee.isAttached();
          if (!gone && session === sessions) throw cause;
        }
      }),
    letGo: () => debuggee.off("detach", left),
  };
}

/** Outlines a box of `page` in `colour`, through the debugger the agent's reader holds. */
export function outlineOn(page: WebContents, colour: Colour): Outline {
  const drawing = drawingOn(page);
  let over = false;
  let last: readonly [box: Box, scale: number] | undefined;
  const hide = async () => {
    if (drawing.isOn()) await drawing.send("Overlay.hideHighlight");
  };
  const draw = async () => {
    if (over || (pictures.get(page) ?? 0) > 0) return;
    if (last === undefined) return hide();
    await drawing.turnOn();
    await drawing.send("Overlay.highlightRect", outlineOf(last[0], colour, last[1]));
  };
  const own: Drawing = { hide: () => drawing.run(hide), again: () => drawing.run(draw) };
  drawings.set(page, own);
  return {
    show: (box, scale) => {
      last = box === undefined ? undefined : [box, scale];
      return drawing.run(draw);
    },
    stop: async () => {
      over = true;
      if (drawings.get(page) === own) drawings.delete(page);
      try {
        await drawing.run(async () => {
          if (drawing.isOn()) await drawing.turnOff();
        });
      } finally {
        drawing.letGo();
      }
    },
  };
}
