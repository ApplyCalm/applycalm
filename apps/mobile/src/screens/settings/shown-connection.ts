import type { Connection } from "@applycalm/core/phone-side/phone-link";

/** How the connection stands for the person, who has `justPressed` Connect again. A computer that
 * refuses at once would leave no sign of the press. */
export const shownConnection = (connection: Connection, justPressed: boolean): Connection =>
  justPressed && connection === "away" ? "calling" : connection;
