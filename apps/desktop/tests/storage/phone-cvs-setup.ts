// A phone the person allowed and one CV on the computer, for phone-cvs.test.ts. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { join } from "node:path";
import { keepOriginal, withOriginals } from "@applycalm/core/cv-originals";
import { addCv, listCvs } from "@applycalm/core/cvs";
import { CvPicture, PhoneCv, PhoneCvs } from "@applycalm/core/phone-link/cvs";
import type { CallName } from "@applycalm/core/phone-link/messages";
import { addEntry, type Entry, type Profile, saveProfile } from "@applycalm/core/profile";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import { Schema } from "effect";
import { createInstance } from "i18next";
import en from "../../locales/en/app.json" with { type: "json" };
import type { Asker } from "../../src/main/asker.ts";
import { checkedHandler } from "../../src/main/checked-handler.ts";
import { type CvsSources, listCvRows } from "../../src/main/cvs-view.ts";
import type { PageAsked } from "../../src/main/pdf-page.ts";
import { PHONE_CVS, type PhoneCalls } from "../../src/main/phone-calls.ts";
import { phoneCvs, PhoneCvInputs } from "../../src/main/phone-cvs.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import type { DrawnPage } from "../../src/shared/pdf-page.ts";
import type { ScriptedPhone } from "../scripted-phone.ts";
import { type Desk, paired, withPhones } from "./phone-desk.ts";

/** The calls on the CVs that only a phone makes, with the channel each reaches. */
export const CV_CALLS = {
  addCvOwnFile: PHONE_CVS.give,
  chooseCvSent: PHONE_CVS.send,
  cvPicture: PHONE_CVS.picture,
  cvToEdit: PHONE_CVS.open,
  removeCv: PHONE_CVS.remove,
  saveCv: PHONE_CVS.save,
};

const strict = { onExcessProperty: "error" } as const;
export const readList = Schema.decodeUnknownSync(PhoneCvs, strict);
const readCv = Schema.decodeUnknownSync(PhoneCv, strict);
export const readPicture = Schema.decodeUnknownSync(CvPicture, strict);

export const PROFILE: Profile = {
  fullName: "Rana Example",
  headline: null,
  notice: null,
  languages: [],
  email: "rana@example.com",
  phone: null,
  location: "Leeds",
  links: [],
  workAuthorization: [],
  preferences: {},
};
export const ROLE: Entry = {
  type: "role",
  org: "Sample Geo",
  title: "Cartographer",
  startDate: "2021",
  endDate: null,
  bullets: ["Drew train routes."],
  skills: ["QGIS", "SQL"],
  useInCvs: true,
  roleId: null,
};
export const OWN = new TextEncoder().encode("%PDF-1.7 a made-up CV");
export const DRAWN: DrawnPage = { pages: 1, width: 2, height: 3, jpeg: "/9j/", text: "As drawn" };

const messages = createInstance();
await messages.init({ resources: { en: { app: en } }, lng: "en", defaultNS: "app" });

/** The calls on the CVs as cvs-ipc.ts serves them, with a stand-in for what needs windows. */
function servedCvs(calls: PhoneCalls, workspace: Desk["workspace"], folder: string) {
  const printed: PrintableCv[] = [];
  const drawn: PageAsked[] = [];
  const faults: unknown[] = [];
  const drawing: { answer: () => DrawnPage | "noPage" | "unreadable" } = { answer: () => DRAWN };
  const sources: CvsSources = {
    workspace,
    folder,
    messages,
    faces: () => Promise.resolve([]),
    drawing: "/drawing",
    failed: (error) => faults.push(error),
  };
  const served = phoneCvs(sources, {
    print: (cv) => {
      printed.push(cv);
      return Promise.resolve(new TextEncoder().encode(JSON.stringify(cv)));
    },
    draw: (asked) => {
      drawn.push(asked);
      return Promise.resolve(drawing.answer());
    },
  });
  const serve = <T>(
    channel: string,
    input: Schema.ConstraintDecoder<T>,
    run: (value: T, asker: Asker) => unknown,
  ) => {
    const handler = checkedHandler(input, run);
    calls.serve(channel, (raw, asker) => handler(true, raw, asker));
  };
  serve(CHANNELS.listCvs, Schema.Undefined, () => workspace(listCvRows(messages, folder)));
  serve(PHONE_CVS.open, PhoneCvInputs.open, served.open);
  serve(PHONE_CVS.picture, PhoneCvInputs.picture, served.picture);
  serve(PHONE_CVS.save, PhoneCvInputs.save, served.save);
  serve(PHONE_CVS.send, PhoneCvInputs.send, served.send);
  serve(PHONE_CVS.give, PhoneCvInputs.give, served.give);
  serve(PHONE_CVS.remove, PhoneCvInputs.remove, served.remove);
  return { served, printed, drawn, faults, drawing };
}

/** The person's one CV on `desk`, and what changes it there. */
async function withCv({ workspace, data }: Desk) {
  const folder = join(data, "workspace");
  await workspace(saveProfile(PROFILE));
  const role = await workspace(addEntry(ROLE));
  const courier = await workspace(addEntry({ ...ROLE, title: "Courier", skills: ["Driving"] }));
  const nights = await workspace(addEntry({ ...ROLE, title: "Night work", useInCvs: false }));
  const maps = { name: "Maps", language: "en", title: "Cartographer", summary: "Draws maps." };
  const cv = await workspace(addCv({ ...maps, entryIds: [role], template: "modern" }));
  const gives = (kind: "pdf" | "docx" = "pdf", bytes = OWN) => {
    const file = { name: `Rana.${kind}`, kind, bytes, hasText: true };
    return workspace(withOriginals(folder, keepOriginal(folder, cv, file)));
  };
  const saved = async () => (await workspace(listCvs)).find(({ id }) => id === cv);
  return { workspace, folder, role, courier, nights, cv: String(cv), gives, saved };
}

/** Makes calls as `phone`, and answers with what the computer said. */
export function asks(phone: ScriptedPhone) {
  let id = 0;
  const call = async (name: CallName, input?: Schema.Json) => {
    id += 1;
    await phone.send({ type: "call", id, name, ...(input === undefined ? {} : { input }) });
    for (;;) {
      const heard = await phone.next();
      assert.notEqual(heard.type, "closed");
      if (heard.type === "answer" && heard.id === id) return heard;
    }
  };
  const value = async (name: CallName, input?: Schema.Json) => {
    const answer = await call(name, input);
    return answer.done ? answer.value : assert.fail(`${name} is refused`);
  };
  /** What the phone reads of the CV, and what its form sends back of that. */
  const opened = async (cv: string) => {
    const read = readCv(await value("cvToEdit", cv)) ?? assert.fail("The CV is there");
    const { choices: _choices, file: _file, usedBy: _used, ...form } = read;
    return { read, form };
  };
  return { call, value, opened };
}

type Made = Awaited<ReturnType<typeof withCv>> &
  ReturnType<typeof servedCvs> &
  ReturnType<typeof asks> &
  Awaited<ReturnType<typeof paired>> & { readonly desk: Desk };

/** Runs `body` with a phone the person allowed and one CV on the computer. */
export const withPhoneAndCv = (body: (made: Made) => Promise<void>) =>
  withPhones(async (desk) => {
    const made = await withCv(desk);
    const calls = servedCvs(desk.calls, made.workspace, made.folder);
    const { phone, invite } = await paired(desk, "Rana’s phone");
    await body({ ...made, ...calls, ...asks(phone), desk, phone, invite });
  });
