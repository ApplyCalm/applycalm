// The connection to the other computer as the page has it. The main process keeps the connection and
// the key for it. The page reads what it shows of that, and asks through the bridge.
import type { FromComputer } from "@applycalm/core/phone-link/messages";
import type { CallEnd } from "@applycalm/core/phone-side/calls";
import type { ComputerLink } from "@applycalm/core/phone-side/computer-link";
import { Schema } from "effect";
import {
  AskComputerSchema,
  type OtherComputer,
  type OtherComputerBridge,
} from "../../shared/other-computer.ts";
import { latestReads } from "../latest.ts";
import { forgetDrawn } from "../workspace/kept.ts";
import { OTHER_ROUTE } from "./other-route.ts";

type Bridge = Pick<
  OtherComputerBridge,
  "getOtherComputer" | "askComputer" | "computerOutdated" | "onOtherComputer" | "onComputerJob"
>;

const mayAsk = Schema.is(AskComputerSchema.fields.name);

/** What the other computer said last of what waits there, as it says it to a phone. */
function saidIn(view: OtherComputer): FromComputer | undefined {
  if (view.state !== "paired" || view.waiting === undefined) return undefined;
  const { waiting, line, atWork } = view;
  return { type: "needsYou", waiting, ...(line && { line }), ...(atWork && { atWork }) };
}

export class BridgeLink implements ComputerLink {
  readonly #bridge: Bridge;
  readonly #listeners = new Set<() => void>();
  readonly #hearers = new Set<(message: FromComputer) => void>();
  readonly #reads = latestReads<OtherComputer>((view) => this.#took(view));
  #view: OtherComputer = { state: "starting" };

  constructor(bridge: Bridge) {
    this.#bridge = bridge;
    bridge.onOtherComputer(() => void this.#read());
    bridge.onComputerJob((change) => this.#tell(change));
    void this.#read();
  }

  readonly view = (): OtherComputer => this.#view;

  readonly isOpen = (): boolean =>
    this.#view.state === "paired" && this.#view.connection === "open";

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

  readonly outdated = (): void => void this.#bridge.computerOutdated();

  #read(): Promise<void> {
    return this.#reads.read(() => this.#bridge.getOtherComputer());
  }

  #took(view: OtherComputer): void {
    this.#view = view;
    // The next computer can have the same numbers, and must not get what was written for this one.
    if (view.state !== "paired") forgetDrawn(OTHER_ROUTE);
    for (const changed of this.#listeners) changed();
    const said = saidIn(view);
    if (said !== undefined) this.#tell(said);
  }

  #tell(message: FromComputer): void {
    for (const hears of this.#hearers) hears(message);
  }
}
