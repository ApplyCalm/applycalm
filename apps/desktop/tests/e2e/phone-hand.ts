// The person's hand on the live tab from their phone, for the app's end-to-end tests: they watch the
// tab, tap what they see on the last picture and answer what the page asks (ARCHITECTURE §8).
import assert from "node:assert/strict";
import type { Locator } from "playwright-core";
import type { Became, FromWatcher } from "@applycalm/core/phone-link/live-tab";
import type { FromComputer } from "@applycalm/core/phone-link/messages";
import type { ScriptedPhone } from "../scripted-phone.ts";
import { type Person, personOn } from "./phone-person.ts";

export const SCREEN = { width: 390, height: 700 };

type Of<K extends FromComputer["type"]> = Extract<FromComputer, { readonly type: K }>;
type Input = Extract<FromWatcher, { readonly id: number }>;
type Bare<I> = I extends unknown ? Omit<I, "id" | "tab"> : never;

/** The last thing the phone heard of each kind. */
interface Heard {
  tabs?: Of<"browserState">;
  control?: Of<"control">;
  picture?: Of<"picture">;
  field?: Of<"field">;
  list?: Of<"choices">["list"];
  box?: Of<"box">["box"];
}

/** Keeps what the phone hears of the tab, and says of each picture at once that it arrived. */
function keepsIn(phone: ScriptedPhone, last: Heard, became: Map<number, Became>) {
  return (heard: FromComputer): void => {
    if (heard.type === "browserState") last.tabs = heard;
    else if (heard.type === "control") last.control = heard;
    else if (heard.type === "field") last.field = heard;
    else if (heard.type === "choices") last.list = heard.list;
    else if (heard.type === "box") last.box = heard.box;
    else if (heard.type === "input") {
      // The field of an earlier input can come late, but never after the answer to the next one.
      delete last.field;
      became.set(heard.id, heard.became);
    } else if (heard.type === "picture") {
      last.picture = heard;
      void phone.send({ type: "seen", picture: heard.number });
    }
  };
}

/** The middle of what `target` shows, by its share of what `picture` shows, in the picture's size. */
async function middleOf(target: Locator, picture: Of<"picture"> | undefined) {
  const [box, page] = await Promise.all([
    target.boundingBox(),
    target.page().evaluate(() => ({ width: innerWidth, height: innerHeight })),
  ]);
  assert.ok(box !== null, "The page shows no such thing");
  assert.ok(picture !== undefined, "The phone has no picture");
  return {
    x: Math.round(((box.x + box.width / 2) / page.width) * picture.width),
    y: Math.round(((box.y + box.height / 2) / page.height) * picture.height),
  };
}

/** Waits until `read` gives something of what the phone heard. */
export const untilOf =
  ({ hear }: Person) =>
  async <T>(read: () => T | undefined): Promise<T> => {
    for (;;) {
      const now = read();
      if (now !== undefined) return now;
      await hear();
    }
  };

/** Picks a tab of `application`, its one at `address` where that is given. */
const isAt =
  (application: string, address?: string) =>
  (one: { readonly application: string; readonly address: string }) =>
    one.application === application && (address === undefined || one.address === address);

/** The person on `phone`, who can use the live tab of an application too. */
export function handOn(phone: ScriptedPhone) {
  const last: Heard = {};
  const became = new Map<number, Became>();
  const person: Person = personOn(phone, keepsIn(phone, last, became));
  const until = untilOf(person);
  let inputs = 0;
  const tabOf = (application: string, address?: string) =>
    until(() => last.tabs?.tabs.find(isAt(application, address))?.id);
  /**
   * Watches the first tab of `application`, or its one at `address`, until its first picture is there,
   * and gives its number.
   */
  const watches = async (application: string, address?: string): Promise<number> => {
    const tab = await tabOf(application, address);
    delete last.picture;
    await phone.send({ type: "watch", tab, ...SCREEN });
    await until(() => (last.picture?.tab === tab ? true : undefined));
    return tab;
  };
  const makes = async (input: Bare<Input>): Promise<Became> => {
    inputs += 1;
    const id = inputs;
    const tab = last.picture?.tab ?? 0;
    await phone.send({ ...input, id, tab });
    return until(() => became.get(id));
  };
  const onLast = () => ({ picture: last.picture?.number ?? 1 });
  /** Taps the middle of `target`, again on the next picture while one is old or the page moves. */
  const taps = async (target: Locator): Promise<Became> => {
    const { picture } = onLast();
    const answer = await makes({ type: "tap", picture, ...(await middleOf(target, last.picture)) });
    if (answer !== "oldPicture" && answer !== "notReady") return answer;
    await until(() => (onLast().picture > picture ? true : undefined));
    return taps(target);
  };
  return {
    ...person,
    last,
    until,
    watches,
    makes,
    taps,
    /** Take control, which the phone hears of too. */
    takes: async (tab: number) => {
      assert.equal((await person.call("takeControl", { tab })).done, true);
      await until(() => (last.control?.yours === true ? true : undefined));
    },
    /** Taps `target` and types `text` there, once the phone's keyboard opens. */
    types: async (target: Locator, text: string) => {
      assert.equal(await taps(target), "sent");
      assert.equal(await until(() => last.field?.takesText), true);
      assert.equal(await makes({ type: "text", ...onLast(), text }), "sent");
    },
    /** Taps the list `target` and chooses the option called `label`. */
    chooses: async (target: Locator, label: string) => {
      delete last.list;
      assert.equal(await taps(target), "sent");
      const list = await until(() => last.list ?? undefined);
      const option = list.options.findIndex((one) => one.label === label);
      assert.equal(await makes({ type: "choose", list: list.id, option }), "sent");
    },
  };
}
export type Hand = ReturnType<typeof handOn>;
