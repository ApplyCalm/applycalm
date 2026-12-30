// The requests of the app's own update. electron-updater sends them all through one executor, and
// this one ends a request that went quiet. The library's token only stops waiting for it: a late
// answer could then write into the file of the next download.
import type { ClientRequest, IncomingMessage } from "electron";
import { ElectronHttpExecutor } from "electron-updater/out/electronHttpExecutor.js";
import type { RequestOptions } from "node:http";
import { stallWatch } from "./update-limits.ts";

// A request waits this long for its answer, and then for each next piece of it.
const QUIET_MS = APPLYCALM_TEST_BUILD ? 5_000 : 60_000;

export class UpdateRequests extends ElectronHttpExecutor {
  constructor() {
    // A proxy that asks for a password hears that there is none, or its request would wait for good.
    super((_proxy, answer) => Reflect.apply(answer, undefined, []));
  }

  override createRequest(
    options: RequestOptions,
    answered: (response: IncomingMessage) => void,
  ): ClientRequest {
    const request = super.createRequest(options, answered);
    const watch = stallWatch(QUIET_MS, () => {
      request.emit("error", new Error(`Nothing came for ${QUIET_MS} ms`));
      request.abort();
    });
    request.on("error", watch.end);
    request.on("abort", watch.end);
    request.on("response", (response) => {
      watch.moved();
      response.on("data", watch.moved);
      response.on("end", watch.end);
    });
    return request;
  }
}
