// The connection to the other computer as the page has it. The main process keeps the connection and
// the key for it. The page reads what it shows of that, and asks through the bridge.
import type { FromWatcher } from "@applycalm/core/phone-link/live-tab";
import type { FromComputer } from "@applycalm/core/phone-link/messages";
import type { CallEnd } from "@applycalm/core/phone-side/calls";
import type { ComputerLink } from "@applycalm/core/phone-side/computer-link";
import type { LiveLink } from "@applycalm/core/phone-side/live/tabs";
import { Schema } from "effect";
import {
  AskComputerSchema,
  type ComputerTabs,
  type OtherComputer,
  type OtherComputerBridge,
} from "../../shared/other-computer.ts";
import { latestReads } from "../latest.ts";
import { forgetDrawn } from "../workspace/kept.ts";
import { OTHER_ROUTE } from "./other-route.ts";

type Bridge = Pick<
  OtherComputerBridge,
  | "getOtherComputer"
  | "askComputer"
  | "tellComputer"
  | "computerOutdated"
  | "onOtherComputer"
  | "onComputerJob"
  | "onComputerTabs"
>;

const mayAsk = Schema.is(AskComputerSchema.fields.name);

/** What the other computer said last of what waits there, as it says it to a phone. */
function saidIn(view: OtherComputer): FromComputer | undefined {
  if (view.state !== "paired" || view.waiting === undefined) return undefined;
  const { waiting, line, atWork } = view;
  return { type: "needsYou", waiting, ...(line && { line }), ...(atWork && { atWork }) };
}

/** The connection that is open, by its number. */
const openIn = (view: OtherComputer): number | undefined =>
  view.state === "paired" && view.connection === "open" ? view.opened : undefined;

export class BridgeLink implements ComputerLink, LiveLink {
  readonly #bridge: Bridge;
  readonly #listeners = new Set<() => void>();
  readonly #hearers = new Set<(message: FromComputer) => void>();
  readonly #reads = latestReads<OtherComputer>((view) => this.#took(view));
  #view: OtherComputer = { state: "starting" };
  /** What the other computer said last of its tabs, which can come before the page knows that it is
   * connected. */
  #tabs: ComputerTabs | undefined;

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
    bridge.onOtherComputer(() => void this.#read());
    bridge.onComputerJob((change) => this.#tell(change));
    bridge.onComputerTabs((tabs) => this.#heard(tabs));
    void this.#read();
  }

  readonly view = (): OtherComputer => this.#view;

  readonly isOpen = (): boolean => openIn(this.#view) !== undefined;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  readonly onMessage = (hears: (message: FromComputer) => void): (() => void) => {
    this.#hearers.add(hears);
    return () => this.#hearers.delete(hears);
  };

  /** Asks for one thing, once. It asks nothing that no page here has a button for. */
  readonly ask: ComputerLink["ask"] = async (name, input): Promise<CallEnd> => {
    if (!mayAsk(name) || input === undefined) return { state: "refused" };
    const end = await this.#bridge.askComputer({ name, input });
    return end.state === "done" ? { state: "done", value: end.value } : end;
  };

  /** Says something of the tab the page watches there. Without a connection it goes nowhere. */
  readonly tell = (message: FromWatcher): void => {
    if (this.isOpen()) void this.#bridge.tellComputer(message);
  };

  readonly outdated = (): void => void this.#bridge.computerOutdated();

  #read(): Promise<void> {
    return this.#reads.read(() => this.#bridge.getOtherComputer());
  }

  #took(view: OtherComputer): void {
    const [before, now] = [openIn(this.#view), openIn(view)];
    const another = now !== undefined && now !== before;
    // One connection ended and the next one opened between two looks. What it took with it is lost.
    if (another && before !== undefined && view.state === "paired")
      this.#shows({ ...view, connection: "calling" });
    // The next computer can have the same numbers, and must not get what was of this one.
    if (view.state !== "paired") {
      forgetDrawn(OTHER_ROUTE);
      this.#tabs = undefined;
    }
    this.#shows(view);
    const said = saidIn(view);
    if (said !== undefined) this.#tell(said);
    if (another && this.#tabs?.opened === now) this.#tell(this.#tabs.said);
  }

  #shows(view: OtherComputer): void {
    this.#view = view;
    for (const changed of this.#listeners) changed();
  }

  /** What belongs to a connection the page does not know of is over, or comes again once it does. */
  #heard(tabs: ComputerTabs): void {
    if (tabs.said.type === "browserState") this.#tabs = tabs;
    if (openIn(this.#view) === tabs.opened) this.#tell(tabs.said);
  }

  #tell(message: FromComputer): void {
    for (const hears of this.#hearers) hears(message);
  }
}
