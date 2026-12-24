// Approve CV from an allowed phone, over its encrypted connection (ARCHITECTURE §8): it names the
// file that goes, and one that approves another card than the person read says why it is refused.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepOriginal, withOriginals } from "@applycalm/core/cv-originals";
import { runsOf } from "@applycalm/core/runs";
import type { Schema } from "effect";
import { checkedHandler } from "../../src/main/checked-handler.ts";
import { saveApproval, toApprove } from "../../src/main/cv-approval.ts";
import { approveCv, tailoredView } from "../../src/main/cv-approve.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { CvApprovalSchema } from "../../src/shared/job.ts";
import { waiting } from "./approval-setup.ts";
import { type Desk, paired, withPhones } from "./phone-desk.ts";

const BYTES = new TextEncoder().encode("%PDF-1.7 a made-up CV");

/** Every approval here is refused before a CV prints. */
const noPrint = () => Promise.reject(new Error("Nothing may print."));

/** A CV with the person's own file, whose changes wait on them, and what their phone sends. */
async function onPhone(desk: Desk) {
  const made = await waiting();
  const { workspace, folder, messages, application, cv } = made;
  const gives = (bytes: Uint8Array) => {
    const given = { name: "Rana Example.pdf", kind: "pdf", bytes, hasText: true } as const;
    return workspace(withOriginals(folder, keepOriginal(folder, cv, given)));
  };
  await gives(BYTES);
  const files = { workspace, folder, messages, faces: () => Promise.resolve([]) };
  const handler = checkedHandler(CvApprovalSchema, (request, asker) =>
    approveCv(files, request, noPrint, asker),
  );
  desk.calls.serve(CHANNELS.approveCv, (input, asker) => handler(true, input, asker));
  const eventsNow = async () => (await workspace(runsOf(application))).flatMap((run) => run.events);
  const card = await tailoredView(files, application, await eventsNow());
  const read = { application: String(application), revision: card?.revision ?? "" };
  const { phone } = await paired(desk, "Rana’s phone");
  let id = 0;
  const approves = async (input: Schema.Json) => {
    id += 1;
    await phone.send({ type: "call", id, name: "approveCv", input });
    for (;;) {
      const heard = await phone.next();
      assert.notEqual(heard.type, "closed");
      if (heard.type === "answer" && heard.id === id) return heard;
    }
  };
  const approvals = async () =>
    (await eventsNow()).filter(({ kind }) => kind === "tailorApproved").length;
  return { ...made, gives, read, approves, approvals };
}

const refused = (id: number, value: string) => ({ type: "answer", id, done: true, value });

void test("a phone's approval that does not say which file goes is refused, whatever it leaves out", () =>
  withPhones(async (desk) => {
    const { read, approves, approvals } = await onPhone(desk);
    const all = { ...read, kept: [], own: true };
    const { own: _own, ...noFile } = all;
    const { revision: _revision, ...noCard } = all;
    const { kept: _kept, ...noChanges } = all;
    // The person's own file has none of the changes, so one that keeps a change says two things.
    const inputs = [noFile, noCard, noChanges, { ...all, own: "yes" }, { ...all, kept: [0] }];
    for (const [at, input] of inputs.entries())
      assert.deepEqual(await approves(input), { type: "answer", id: at + 1, done: false });
    assert.equal(await approvals(), 0);
  }));

void test("a phone that approves a file the person replaced since hears that the card changed", () =>
  withPhones(async (desk) => {
    const { gives, read, approves, approvals } = await onPhone(desk);
    await gives(new TextEncoder().encode("%PDF-1.7 another made-up CV"));
    for (const [at, own] of [true, false].entries())
      assert.deepEqual(await approves({ ...read, kept: [], own }), refused(at + 1, "changed"));
    assert.equal(await approvals(), 0);
  }));

void test("a phone that approves a CV an entry was kept out of since hears that the card changed", () =>
  withPhones(async (desk) => {
    const { exclude, workspace, read, approves, approvals } = await onPhone(desk);
    await exclude(workspace);
    assert.deepEqual(await approves({ ...read, kept: [], own: true }), refused(1, "changed"));
    assert.equal(await approvals(), 0);
  }));

void test("a phone that approves what the computer approved before it hears that nothing waits", () =>
  withPhones(async (desk) => {
    const { workspace, folder, messages, application, read, approves, approvals } =
      await onPhone(desk);
    const reviewed = await workspace(toApprove(application, [], messages, read.revision));
    await workspace(saveApproval(folder, messages, reviewed, BYTES));
    assert.deepEqual(await approves({ ...read, kept: [], own: true }), refused(1, "notWaiting"));
    assert.equal(await approvals(), 1);
  }));
