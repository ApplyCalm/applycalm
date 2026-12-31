// The way to ApplyCalm's own server, which is optional. A build that was given no address of it has
// none, and then nothing here or in a phone's app calls one.
import type { ServerAt } from "@applycalm/server-contract/client";
import { app, net } from "electron";
import { serverOf } from "./test-run.ts";

// The app's own page goes the same way, through a proxy that the computer's system names.
const throughChromium: ServerAt["fetch"] = (input, init) =>
  net.fetch(input instanceof URL ? input.href : input, init);

export function ownServer(): ServerAt | undefined {
  const address = serverOf(process.env, APPLYCALM_TEST_BUILD, APPLYCALM_SERVER);
  if (address === undefined) return undefined;
  return { address, version: app.getVersion(), fetch: throughChromium };
}
