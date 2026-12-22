// Stands in for the boxes Electron draws when a page calls alert() or confirm(), so a run reads and
// answers them and none reaches the screen of whoever sits here (AGENTS.md, rule 1).
import type { EventEmitter } from "node:events";
import { app, dialog } from "electron";

/** A box a page opened, that Electron would have drawn, and the person's answer to it. */
export interface DrawnBox {
  readonly kind: string;
  readonly words: string;
  readonly answer: (accept: boolean) => void;
}

export interface DrawnBoxes {
  /** Every box drawn so far that the run has not taken. */
  readonly drawn: DrawnBox[];
  /** Takes the next box, once a page opens one. */
  readonly next: () => Promise<DrawnBox>;
  /** Drops the boxes and whoever waits for one, as a case that failed leaves both to the next. */
  readonly clear: () => void;
}

interface Asked {
  readonly dialogType: string;
  readonly messageText: string;
}

/** Fails a run whose page opens a box that nothing answers, before Electron can draw it. */
export function drawNoBox(): void {
  dialog.showMessageBox = () => {
    throw new Error("A box was about to be drawn on the screen");
  };
}

/** Catches the boxes of every page made from now on. It runs before the first tab is made. */
export function catchBoxes(): DrawnBoxes {
  const drawn: DrawnBox[] = [];
  const waiting: ((box: DrawnBox) => void)[] = [];
  const draw = (asked: Asked, answered: (accept: boolean, words: string) => void) => {
    const { dialogType: kind, messageText: words } = asked;
    const box = { kind, words, answer: (accept: boolean) => answered(accept, "") };
    const wakes = waiting.shift();
    if (wakes === undefined) drawn.push(box);
    else wakes(box);
  };
  app.on("web-contents-created", (_event, contents) => {
    const page: EventEmitter = contents;
    page.removeAllListeners("-run-dialog");
    page.on("-run-dialog", draw);
  });
  return {
    drawn,
    next: () => {
      const box = drawn.shift();
      return box === undefined ? new Promise((wake) => waiting.push(wake)) : Promise.resolve(box);
    },
    clear: () => {
      drawn.length = 0;
      waiting.length = 0;
    },
  };
}
