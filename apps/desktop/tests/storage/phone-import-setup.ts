// The import of a CV from a file on a phone, for its tests: the computer's real import on a fresh
// workspace, the scripted AI, and a phone that reads the import over the wire. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { listCvs } from "@applycalm/core/cvs";
import { fieldsOf } from "@applycalm/core/import-fields";
import { readSave } from "@applycalm/core/import-read";
import { PhoneCvImport } from "@applycalm/core/phone-link/cv-import";
import { listEntries } from "@applycalm/core/profile";
import type { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Schema } from "effect";
import { type Asker, phoneAsker } from "../../src/main/asker.ts";
import { FileParts } from "../../src/main/phone-file.ts";
import { phoneImport } from "../../src/main/phone-import.ts";
import { toolsOf } from "../main/tools-of.ts";
import { BYTES, FILE, finds, importOn } from "./kept-import.ts";

export const digest = createHash("sha256").update(BYTES).digest("hex");
const wired = Schema.encodeUnknownSync(Schema.fromJsonString(PhoneCvImport));
const heard = Schema.decodeUnknownSync(Schema.fromJsonString(PhoneCvImport));

/** A file of the CV engine's own tests. */
export const fixture = (name: string) =>
  new Uint8Array(
    readFileSync(
      new URL(`../../../../packages/resume-engine/tests/fixtures/${name}`, import.meta.url),
    ),
  );

/** An allowed phone, by its number, on a connection of its own. */
export const phoneOf = (number: number): Asker => ({
  ...phoneAsker(() => true, number),
  parts: new FileParts(),
});

/** The import of a fresh workspace, and what the phone `RANA` does with it. */
export function phoneOn(harness: () => ReturnType<typeof fakeHarness> = finds) {
  const faults: unknown[] = [];
  const made = importOn(harness);
  const { kept, agentOf } = made;
  const phones = phoneImport({
    kept,
    agentOf,
    tools: toolsOf({}, made.settings.current).now,
    failed: (error) => void faults.push(error),
  });
  const rana = phoneOf(1);
  const sends = (bytes = BYTES, name = FILE, asker = rana) =>
    phones.give({ name, size: bytes.length, from: 0, bytes }, asker);
  /** What the phone hears of it, over the wire. */
  const now = async (asker = rana) => heard(wired(await phones.look(undefined, asker)));
  const keyNow = async () => {
    const read = (await now()).now;
    return "import" in read ? read.import : assert.fail(`There is no import, but ${read.kind}`);
  };
  /** The name of the import, and who would read its file, as a phone names both with its press. */
  const shownTo = async () => {
    const read = (await now()).now;
    assert.ok(read.kind === "file" && read.agent !== null);
    return { import: read.import, to: read.agent };
  };
  /** The review, once the AI is done with the file. */
  const reviewed = async (asker = rana) => {
    for (;;) {
      const read = (await now(asker)).now;
      if (read.kind === "review") return read;
      if (read.kind !== "reading") assert.fail(`There is no review, but ${read.kind}`);
      await new Promise((next) => setImmediate(next));
    }
  };
  /** The file again, once a run brought nothing. */
  const broughtNothing = async () => {
    for (;;) {
      const read = (await now()).now;
      if (read.kind === "file") return read;
      await new Promise((next) => setImmediate(next));
    }
  };
  /** The Save of what `shown` shows, with `changes` made on the phone. */
  const saveOf = (
    { import: of, mark, review, values }: Awaited<ReturnType<typeof reviewed>>,
    changes: Readonly<Record<string, string>> = {},
  ) => {
    const fields = fieldsOf(review, { ...values, ...changes });
    const read = readSave(review, (name) => fields[name] ?? "");
    assert.ok("input" in read);
    return { import: of, mark, kept: read.input };
  };
  const reads = async (asker = rana) => phones.read(await shownTo(), asker);
  const saved = async () => ({
    cvs: await made.workspace(listCvs),
    entries: await made.workspace(listEntries),
  });
  const does = { sends, now, keyNow, shownTo, reviewed, broughtNothing, saveOf, reads, saved };
  return { ...made, ...does, phones, rana, faults };
}
