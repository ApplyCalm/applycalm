// What the end-to-end tests do as a person on a scripted phone the desktop allowed (ARCHITECTURE
// §8). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import type { Page } from "playwright-core";
import { ApproveCv, CvApproved, PhoneJob } from "@applycalm/core/phone-link/job";
import type { CallName, FromComputer, NeedsYou } from "@applycalm/core/phone-link/messages";
import { Schema } from "effect";
import type { ScriptedPhone } from "../scripted-phone.ts";
import { fakeHarnessFile, freshFolder, startApp } from "./app.ts";
import { importCvs, STRENGTH } from "./fit-steps.ts";
import { send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { HERE, pairOne } from "./phone-steps.ts";

const readJob = Schema.decodeUnknownSync(PhoneJob);
const readApproved = Schema.decodeUnknownSync(CvApproved);

/**
 * The person on `phone`: what they hear waits on them, and what they call. `also` hears every
 * message as it comes.
 */
export function personOn(phone: ScriptedPhone, also: (heard: FromComputer) => void = () => {}) {
  let needs: NeedsYou["waiting"] = [];
  let calls = 0;
  const hear = async () => {
    const heard = await phone.next();
    assert.ok(heard.type !== "closed" && heard.type !== "ended" && heard.type !== "opened");
    if (heard.type === "needsYou") needs = heard.waiting;
    also(heard);
    return heard;
  };
  const call = async (name: CallName, input?: Schema.Json) => {
    calls += 1;
    const id = calls;
    await phone.send({ type: "call", id, name, ...(input === undefined ? {} : { input }) });
    for (;;) {
      const heard = await hear();
      if (heard.type === "answer" && heard.id === id) return heard;
    }
  };
  /** Reads the application once it waits on the person for `kind`: the first, or the one named. */
  const waitsFor = async (kind: NeedsYou["waiting"][number]["kind"], named?: string) => {
    for (;;) {
      const first = needs.find(({ application }) => named === undefined || application === named);
      if (first?.kind === kind) return first.application;
      await hear();
    }
  };
  const job = async (application: string) => {
    const read = await call("getJob", application);
    assert.ok(read.done);
    return readJob(read.value);
  };
  /** Waits until nothing waits on the person. */
  const untilNothing = async () => {
    while (needs.length > 0) await hear();
  };
  return { call, hear, waitsFor, job, untilNothing, waiting: () => needs };
}
export type Person = ReturnType<typeof personOn>;

interface Started {
  /** Whether the agent runs with the person's own setup. */
  readonly ownSetup?: boolean;
  readonly stepMode?: "ask" | "fill";
  readonly start?: typeof HERE & { readonly main?: string; readonly siteHere?: string };
}

/** A new application page with the person's CVs in the profile and their phone connected. */
export async function withPhone(
  name: string,
  language: "en" | "ar",
  turns: readonly object[],
  { ownSetup = false, stepMode = "fill", start = HERE }: Started = {},
) {
  const folder = freshFolder(name);
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns })}\n`);
  const options = { language, appearance: "light", ownSetup, stepMode } as const;
  const app = await startApp(folder, options, start);
  const say = messagesOf(language);
  const { phone, invite } = await pairOne(app.page, say, folder, "Rana’s phone");
  await app.page.goto("applycalm://app/index.html#workspace/new");
  await importCvs(app.page);
  return { app, say, person: personOn(phone), phone, invite, folder };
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

/** Takes an application on `form` up to its fill, all from the phone. */
export async function fillsFrom(person: Person, page: Page, say: Say, form: string) {
  await send(page, say, form);
  const application = await confirmsSite(person, form);
  await choosesCv(person, application);
  return application;
}
