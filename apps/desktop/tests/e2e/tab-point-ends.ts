// What tab-host.ts runs for point-ends.e2e.ts: pointings that end, or that are cut off, at the
// moments that can go wrong. It gives what the agent still has after each, what the page still
// holds for the app, what is drawn, and which failures rose.
import { writeFileSync } from "node:fs";
import { pictureOf } from "@applycalm/browser-engine/look";
import { withoutOutline } from "@applycalm/browser-engine/outline";
import type { FieldPointer } from "@applycalm/browser-engine/point";
import { fieldsOf } from "@applycalm/browser-engine/point-fields";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { WebContents } from "electron";
import { Option, Schema } from "effect";
import { inPage, middleOf, outlined, outlinedIn, pointedOn, pointedTab } from "./tab-pointed.ts";

/** The time a read has here, and the longer time a page answers nothing. */
const LIMIT_MS = 1500;
const BUSY = "(() => { const end = Date.now() + 3000; while (Date.now() < end); return 0; })()";

const FRAME_ANEW =
  "(() => { const one = document.getElementById('board'); return new Promise((go) => { one.addEventListener('load', () => go(0), { once: true }); one.src += '?next'; }); })()";

type Hears = (method: string, params: unknown, answer: Promise<unknown>) => void;

/** Tells `hears` each command the app sends `page`, with its answer. Returns the way to stop. */
function hearsCommands(page: WebContents, hears: Hears): () => void {
  const { debugger: debuggee } = page;
  const send = debuggee.sendCommand.bind(debuggee);
  debuggee.sendCommand = (method, params, session) => {
    const answer = send(method, params, session);
    hears(method, params, answer);
    return answer;
  };
  return () => {
    debuggee.sendCommand = send;
  };
}

/** What the agent's last read still names: elements of the page itself, and of each frame in it. */
async function namedIn(reader: PageReader) {
  const refs = await reader.inRead((_tab, seen) => Promise.resolve([...seen.keys()]));
  const frames = new Set((refs ?? []).flatMap((ref) => /^(f\d+)e\d+$/.exec(ref)?.[1] ?? []));
  return { page: refs?.some((ref) => /^e\d+$/.test(ref)) ?? false, frames: frames.size };
}

/** Whether the agent can still act by its last read. */
const actsOn = async (reader: PageReader): Promise<boolean> =>
  (await reader.inRead(() => Promise.resolve(true))) ?? false;

const never = () => new Promise<never>(() => undefined);

/** Reads for the person that run out of time, or that are stopped, while the page answers nothing. */
async function lateReads(page: WebContents, reader: PageReader) {
  await reader.snapshot();
  const busy = inPage(page, BUSY);
  const late = await reader.aside(fieldsOf);
  await busy;
  const afterLate = await actsOn(reader);
  const hung = await reader.aside(never);
  const afterHung = await actsOn(reader);
  const again = inPage(page, BUSY);
  const stop = new AbortController();
  const stopping = reader.aside(fieldsOf, stop.signal);
  const since = Date.now();
  stop.abort();
  const stopped = await stopping;
  const atOnce = Date.now() - since < 1000;
  await again;
  const afterStop = await actsOn(reader);
  // The frame's next document gives its fields the refs the old one's had.
  await inPage(page, FRAME_ANEW);
  const beforeAnew = await namedIn(reader);
  await reader.aside(fieldsOf);
  const afterAnew = await namedIn(reader);
  const told = { late, afterLate, hung, afterHung, stopped, atOnce, afterStop };
  return { ...told, beforeAnew, afterAnew };
}

const Held = Schema.Struct({ result: Schema.Struct({ objectId: Schema.String }) });
const heldIn = Schema.decodeUnknownOption(Held);
const releasedIn = Schema.decodeUnknownOption(Schema.Struct({ objectId: Schema.String }));

/** The page's objects the app holds, by the commands that got and released them. */
function objectsOf(page: WebContents) {
  const open = new Set<string>();
  const stop = hearsCommands(page, (method, params, answer) => {
    if (method === "Runtime.releaseObject") {
      for (const { objectId } of Option.toArray(releasedIn(params))) open.delete(objectId);
      return;
    }
    void Promise.allSettled([answer]).then(([done]) => {
      const given = done.status === "fulfilled" ? done.value : undefined;
      for (const { result } of Option.toArray(heldIn(given))) open.add(result.objectId);
      return undefined;
    });
  });
  return { open, stop };
}

/**
 * Points until the reader gave the pointing `most` of the page's objects, then stops. Gives how
 * many it left, without the document of each frame, which the agent's last read keeps.
 */
async function stopsAfter(page: WebContents, reader: PageReader, most: number) {
  let pointer: FieldPointer | undefined;
  const { open, stop } = objectsOf(page);
  const using = Promise.withResolvers<undefined>();
  const stops: Pick<PageReader, "aside"> = {
    aside: (use, over) =>
      reader.aside(async (tab, read, late) => {
        const given = use(tab, read, late);
        while (open.size < most) await inPage(page, "0");
        pointer?.stop();
        using.resolve(undefined);
        return given;
      }, over),
  };
  ({ pointer } = pointedOn(page, stops));
  pointer.step(1);
  await using.promise;
  // The agent's own next read comes after it, and what is let go goes meanwhile.
  await reader.snapshot();
  const documents = 1 + (await namedIn(reader)).frames;
  for (let turns = 0; turns < 200 && open.size > documents; turns += 1) await inPage(page, "0");
  stop();
  return open.size - documents;
}

/** Stops as the outline is on its way to the page. */
async function stopsDrawing(page: WebContents, reader: PageReader) {
  const { pointer } = pointedOn(page, reader);
  const drawing = Promise.withResolvers<undefined>();
  const stop = hearsCommands(page, (method) => {
    if (method !== "Overlay.enable") return;
    pointer.stop();
    drawing.resolve(undefined);
  });
  pointer.over(await middleOf(page, "city"));
  await drawing.promise;
  await reader.snapshot();
  stop();
  return outlined(page);
}

/** Pictures of the page while a field of it is outlined. */
async function picturesOf(page: WebContents, reader: PageReader) {
  const { pointer, next } = pointedOn(page, reader);
  const at = await middleOf(page, "city");
  await next((on) => on.over(at));
  const pointing = await outlined(page);
  const kept = await withoutOutline(page, () => pictureOf(page));
  const back = await outlined(page);
  pointer.stop();
  return { pointing: pointing > 100, kept: outlinedIn(kept ?? ""), back: back > 100 };
}

/** What rose when the debugger goes as the outline ends, and when a command of its fails. */
async function endsBadly(page: WebContents, reader: PageReader) {
  const rose: string[] = [];
  const hear = (cause: unknown) => void rose.push(String(cause));
  // The host ends at a failure that rose, and here one is meant to.
  const others = process.listeners("unhandledRejection");
  process.removeAllListeners("unhandledRejection").on("unhandledRejection", hear);
  const at = await middleOf(page, "city");
  const { debugger: debuggee } = page;
  const send = debuggee.sendCommand.bind(debuggee);
  const fails = async (hide: () => Promise<unknown>) => {
    const { pointer, next } = pointedOn(page, reader);
    await next((on) => on.over(at));
    debuggee.sendCommand = (method, params, session) =>
      method === "Overlay.hideHighlight" ? hide() : send(method, params, session);
    pointer.stop();
    await inPage(page, "0");
    debuggee.sendCommand = send;
    return rose.splice(0);
  };
  const refused = await fails(() => Promise.reject(new Error("no such command")));
  const detached = await fails(() => {
    const hiding = send("Overlay.hideHighlight");
    debuggee.detach();
    return hiding;
  });
  process.off("unhandledRejection", hear);
  for (const other of others) process.on("unhandledRejection", other);
  return { refused, detached };
}

export async function pointEndsOnTab(run: { readonly page: string; readonly result: string }) {
  const { page, reader, close } = await pointedTab(run.page, LIMIT_MS);
  const reads = await lateReads(page, reader);
  const held = [await stopsAfter(page, reader, 0), await stopsAfter(page, reader, 12)];
  const drawn = await stopsDrawing(page, reader);
  const pictures = await picturesOf(page, reader);
  const rose = await endsBadly(page, reader);
  writeFileSync(run.result, JSON.stringify({ reads, held, drawn, pictures, rose }));
  close();
}
