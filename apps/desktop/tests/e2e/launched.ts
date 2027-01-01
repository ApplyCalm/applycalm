// A started app as a test waits for it: its DevTools address, its first page, and its end.
import type { ChildProcess } from "node:child_process";
import { Schema } from "effect";
import { codeOfEnd } from "../../src/main/limit-end.ts";

/** Whether `child` has ended, or never began. */
export const isOver = (child: ChildProcess): boolean =>
  child.pid === undefined || child.exitCode !== null || child.signalCode !== null;

/**
 * The code `child` ends with, which is 0 for a quit its own limit ended (limit-end.ts). One still
 * running after `ms` is killed, and fails.
 */
export function exitCode(child: ChildProcess, ms: number): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`The copy was still running after ${ms} ms`));
    }, ms);
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("exit", (code, signal) => {
      clearTimeout(timer);
      resolve(codeOfEnd(code, signal));
    });
  });
}

// Chromium prints the DevTools address on stderr once its port is open.
export function devToolsEndpoint(child: ChildProcess, ms: number): Promise<string> {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  let output = "";
  const hears = (chunk: Buffer) => {
    output += chunk.toString();
    // The line may come in pieces, so only its end says that the address is whole.
    const address = /DevTools listening on (ws:\/\/\S+)\s/.exec(output)?.[1];
    if (address !== undefined) resolve(address);
  };
  const timer = setTimeout(() => reject(new Error(`No DevTools address in ${ms} ms`)), ms);
  child.stderr?.on("data", hears);
  child.once("error", reject);
  const ended = (code: number | null, signal: NodeJS.Signals | null) =>
    reject(new Error(`The app exited (${code ?? signal}) before DevTools opened: ${output}`));
  child.once("exit", ended);
  return promise.finally(() => {
    clearTimeout(timer);
    child.off("exit", ended);
    // The app writes on for as long as it runs, so its pipe is still emptied, and nothing is kept.
    child.stderr?.off("data", hears).resume();
  });
}

const parseMessage = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      method: Schema.optionalKey(Schema.String),
      params: Schema.optionalKey(
        Schema.Struct({
          targetInfo: Schema.optionalKey(
            Schema.Struct({ type: Schema.String, url: Schema.String }),
          ),
        }),
      ),
    }),
  ),
);

const PAGE_EVENTS: readonly (string | undefined)[] = [
  "Target.targetCreated",
  "Target.targetInfoChanged",
];

/**
 * Whether DevTools' `message` tells of a page that is loading an address. The window's page is
 * announced with none, and gets the app's address a moment later. Playwright attached in between,
 * under load, and then reported no page.
 */
export function pageLoading(message: string): boolean {
  const { method, params } = parseMessage(message);
  const target = params?.targetInfo;
  if (!PAGE_EVENTS.includes(method) || target?.type !== "page") return false;
  return target.url !== "" && target.url !== "about:blank";
}

/**
 * Resolves once DevTools tells of a page loading an address. Asked to, it announces the pages open
 * already too.
 */
export function pageAnnounced(endpoint: string, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(endpoint);
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error(`The app opened no window in ${ms} ms`));
    }, ms);
    socket.addEventListener("open", () => {
      socket.send(
        JSON.stringify({ id: 1, method: "Target.setDiscoverTargets", params: { discover: true } }),
      );
    });
    socket.addEventListener("message", (event) => {
      if (!pageLoading(String(event.data))) return;
      clearTimeout(timer);
      socket.close();
      resolve();
    });
    const gone = () => {
      clearTimeout(timer);
      reject(new Error("The app's DevTools closed before its window opened"));
    };
    socket.addEventListener("error", gone);
    socket.addEventListener("close", gone);
  });
}

/**
 * The app's DevTools address, once its window has a page. Playwright never reports a page that
 * Electron opens after Playwright attached, so a test that attached first waited in vain.
 */
export async function windowOpened(child: ChildProcess, ms: number): Promise<string> {
  const endpoint = await devToolsEndpoint(child, ms);
  await pageAnnounced(endpoint, ms);
  return endpoint;
}
