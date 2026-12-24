// What the end-to-end tests do as a person on a scripted phone the desktop allowed (ARCHITECTURE
// §8). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { ApproveCv, CvApproved, PhoneJob } from "@applycalm/core/phone-link/job";
import type { CallName, NeedsYou } from "@applycalm/core/phone-link/messages";
import { Schema } from "effect";
import type { ScriptedPhone } from "../scripted-phone.ts";
import { fakeHarnessFile, freshFolder, startApp } from "./app.ts";
import { importCvs, STRENGTH } from "./fit-steps.ts";
import { messagesOf } from "./messages.ts";
import { HERE, pairOne } from "./phone-steps.ts";

const readJob = Schema.decodeUnknownSync(PhoneJob);
const readApproved = Schema.decodeUnknownSync(CvApproved);

/** The person on `phone`: what they hear waits on them, and what they call. */
function personOn(phone: ScriptedPhone) {
  let needs: NeedsYou["waiting"] = [];
  let calls = 0;
  const hear = async () => {
    const heard = await phone.next();
    if (heard.type === "needsYou") needs = heard.waiting;
    return heard;
  };
  const call = async (name: CallName, input?: Schema.Json) => {
    calls += 1;
    const id = calls;
    await phone.send({ type: "call", id, name, ...(input === undefined ? {} : { input }) });
    for (;;) {
      const heard = await hear();
      assert.notEqual(heard.type, "closed");
      if (heard.type === "answer" && heard.id === id) return heard;
    }
  };
  /** Reads the application once it waits on the person for `kind`: the first, or the one named. */
  const waitsFor = async (kind: NeedsYou["waiting"][number]["kind"], named?: string) => {
    for (;;) {
      const first = needs.find(({ application }) => named === undefined || application === named);
      if (first?.kind === kind) return first.application;
      assert.notEqual((await hear()).type, "closed");
    }
  };
  const job = async (application: string) => {
    const read = await call("getJob", application);
    assert.ok(read.done);
    return readJob(read.value);
  };
  /** Waits until nothing waits on the person. */
  const untilNothing = async () => {
    while (needs.length > 0) assert.notEqual((await hear()).type, "closed");
  };
  return { call, waitsFor, job, untilNothing, waiting: () => needs };
}
export type Person = ReturnType<typeof personOn>;

interface Started {
  /** Whether the agent runs with the person's own setup. */
  readonly ownSetup?: boolean;
  readonly start?: typeof HERE & { readonly main?: string };
}

/** A new application page with the person's CVs in the profile and their phone connected. */
export async function withPhone(
  name: string,
  language: "en" | "ar",
  turns: readonly object[],
  { ownSetup = false, start = HERE }: Started = {},
) {
  const folder = freshFolder(name);
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns })}\n`);
  const app = await startApp(folder, { language, appearance: "light", ownSetup }, start);
  const say = messagesOf(language);
  const { phone } = await pairOne(app.page, say, folder, "Rana’s phone");
  await app.page.goto("applycalm://app/index.html#workspace/new");
  await importCvs(app.page);
  return { app, say, person: personOn(phone), phone, folder };
}

/** Confirms the site the agent asks about, and gives the application's id. */
export async function confirmsSite(
  { call, waitsFor, job }: Person,
  form: string,
  named?: string,
): Promise<string> {
  const application = await waitsFor("site", named);
  const { site, company, waits } = await job(application);
  const { host, hostname } = new URL(form);
  assert.ok(site !== null);
  assert.ok(site.address.includes(host));
  assert.deepEqual([company, waits, site.domain], ["Orchard Lane", "site", hostname]);
  const { domain, asked } = site;
  const answer = { application, domain, asked, confirmed: true };
  assert.equal((await call("answerSite", answer)).done, true);
  return application;
}

/** Chooses the CV the agent proposes, and reads its changes with the file the person gave for it. */
export async function readsChanges({ call, waitsFor, job }: Person, application: string) {
  await waitsFor("fit");
  const { fit } = await job(application);
  assert.deepEqual([fit?.strengths, fit?.cvs.length], [[STRENGTH], 2]);
  const cv = fit?.proposed ?? "";
  const choice = { application, cv, language: fit?.language ?? "" };
  assert.equal((await call("chooseCv", choice)).done, true);
  await waitsFor("cvChanges");
  const { cvChanges, cvSaved } = await job(application);
  assert.ok(cvChanges !== null);
  assert.equal(cvSaved, false);
  assert.deepEqual(cvChanges.original, { name: "support.pdf", goes: true, hasText: true });
  return cvChanges;
}

/** What the computer answers to an approval. */
export async function approves({ call }: Person, approval: typeof ApproveCv.Type) {
  const answer = await call("approveCv", approval);
  assert.ok(answer.done);
  return readApproved(answer.value);
}

/** Chooses the CV the agent proposes, and approves it with its changes, which is ApplyCalm's PDF. */
export async function choosesCv(person: Person, application: string): Promise<void> {
  const { sections, revision } = await readsChanges(person, application);
  const lines = sections.flatMap((section) => section.lines);
  const kept = [...new Set(lines.flatMap(({ change }) => (change ? [change.index] : [])))];
  assert.ok(kept.length > 0);
  // One that does not say which file goes approves none, and neither does one of another card.
  assert.equal((await person.call("approveCv", { application, kept, revision })).done, false);
  const approval = { application, kept, revision, own: false };
  assert.equal(await approves(person, { ...approval, revision: "0".repeat(64) }), "changed");
  assert.equal(await approves(person, approval), true);
}
