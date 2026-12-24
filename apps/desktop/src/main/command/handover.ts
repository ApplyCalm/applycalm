// Hears the messages the command line tool hands to the open app (ARCHITECTURE §9). A second start
// of the program is the way the system has for it, which only the person's own programs can use.
import { app } from "electron";
import { type Handover, handoverIn } from "./words.ts";

/** Gives `said` each message a second start hands over, checked by its schema. */
export function hearHandovers(said: (message: Handover) => void): void {
  app.on("second-instance", (_event, _words, _folder, data) => {
    const message = handoverIn(data);
    if (message !== undefined) said(message);
  });
}
