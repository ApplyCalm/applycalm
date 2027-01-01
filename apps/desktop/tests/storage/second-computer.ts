// ApplyCalm on a second computer for the tests, which opens the applications of the one of
// phone-desk.ts. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { after } from "node:test";
import { writeInvite } from "@applycalm/core/phone-link/invite";
import type { FromComputer } from "@applycalm/core/phone-link/messages";
import type { AtServer } from "@applycalm/core/phone-side/ways";
import { OTHER_COMPUTER_FILE, OtherComputerLink } from "../../src/main/other-computer.ts";
import type { OtherComputer } from "../../src/shared/other-computer.ts";
import { inTime } from "../scripted-phone.ts";
import { testFolder } from "./folder.ts";
import { asking, type Desk, newInvite } from "./phone-desk.ts";

const root = testFolder("other-computer");
export const dataFolder = () => mkdtempSync(join(root, "data-"));
const links: OtherComputerLink[] = [];
// A test that fails before its own quit must not keep the run open.
after(() => Promise.all(links.map((link) => link.quit())));

/** ApplyCalm on a second computer, with the folder `data` of its own, in a build that knows `server`
 * where one is given. */
export function second(data = dataFolder(), server?: AtServer) {
  let news = Promise.withResolvers<void>();
  const told = () => {
    news.resolve();
    news = Promise.withResolvers();
  };
  const heard: FromComputer[] = [];
  const link = new OtherComputerLink({
    data,
    name: "Kitchen Mac",
    server,
    changed: told,
    heard: (message) => {
      heard.push(message);
      told();
    },
  });
  links.push(link);
  const until = async <T>(fits: (view: OtherComputer) => T | undefined): Promise<T> => {
    for (;;) {
      const { promise } = news;
      const found = fits(link.view());
      if (found !== undefined) return found;
      await inTime(promise);
    }
  };
  return { link, data, heard, until, file: join(data, OTHER_COMPUTER_FILE) };
}
export type Second = ReturnType<typeof second>;

export const open = (view: OtherComputer) =>
  view.state === "paired" && view.connection === "open" && view.waiting !== undefined
    ? view
    : undefined;

export const failed = (view: OtherComputer) => (view.state === "pairingFailed" ? view : undefined);

/** Pairs `here` with the computer of `desk`, whose person presses Allow. */
export async function pairs(desk: Desk, here: Second) {
  await here.link.start();
  assert.equal(await here.link.pair(` ${writeInvite(await newInvite(desk))}\n`), "started");
  const { ask, name, digits } = await asking(desk);
  const shown = await here.until((view) => (view.state === "pairing" ? view.digits : undefined));
  assert.deepEqual([name, shown], ["Kitchen Mac", digits]);
  await desk.access.answer(ask, true);
  return here.until(open);
}
