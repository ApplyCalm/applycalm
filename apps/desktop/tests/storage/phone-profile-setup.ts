// A phone the person allowed and a profile on the computer, for phone-profile.test.ts. Made-up data
// only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { addCv, listCvs } from "@applycalm/core/cvs";
import { PhoneProfile, PhoneProfileRow } from "@applycalm/core/phone-link/profile";
import { addEntry, type Entry, type Profile, saveProfile } from "@applycalm/core/profile";
import { RowIdSchema } from "@applycalm/core/profile-inputs";
import { Schema } from "effect";
import type { Asker } from "../../src/main/asker.ts";
import { checkedHandler } from "../../src/main/checked-handler.ts";
import { PHONE_PROFILE, type PhoneCalls } from "../../src/main/phone-calls.ts";
import { phoneProfile } from "../../src/main/phone-profile.ts";
import { ProfileChangeInputs, profileChanges } from "../../src/main/profile-changes.ts";
import { readProfile } from "../../src/main/profile-store.ts";
import { asks } from "./phone-cvs-setup.ts";
import { type Desk, paired, withPhones } from "./phone-desk.ts";

const strict = { onExcessProperty: "error" } as const;
const readWhole = Schema.decodeUnknownSync(PhoneProfile, strict);
const readRow = Schema.decodeUnknownSync(PhoneProfileRow, strict);

export const PROFILE: Profile = {
  fullName: "Rana Example",
  headline: "Cartographer",
  notice: "One month",
  languages: ["Arabic, native", "English, fluent"],
  email: "rana@example.com",
  phone: null,
  location: "Leeds",
  links: ["example.com/rana"],
  workAuthorization: ["UK: yes"],
  preferences: {
    targetRoles: "Cartographer",
    salaryFrom: "30000",
    salaryCurrency: "GBP",
    salaryPer: "year",
    someOther: "kept as it is",
  },
};
const ROLE: Entry = {
  type: "role",
  org: "Sample Geo",
  title: "Cartographer",
  startDate: "2021",
  endDate: null,
  bullets: ["Drew train routes.", "Checked them."],
  skills: ["QGIS", "SQL"],
  useInCvs: true,
  roleId: null,
};

/** The calls on the profile, with the channel each reaches. */
export const PROFILE_CALLS: Readonly<Record<string, string>> = {
  getProfile: PHONE_PROFILE.read,
  profileRow: PHONE_PROFILE.row,
  removeFromProfile: PHONE_PROFILE.remove,
  saveCertification: PHONE_PROFILE.certification,
  saveContact: PHONE_PROFILE.contact,
  saveEntry: PHONE_PROFILE.entry,
  saveJob: PHONE_PROFILE.job,
  saveJobWork: PHONE_PROFILE.work,
  savePreferences: PHONE_PROFILE.preferences,
  saveStudy: PHONE_PROFILE.study,
};

/** The calls on the profile as profile-ipc.ts serves them. */
function servedProfile(calls: PhoneCalls, workspace: Desk["workspace"]) {
  const removals: string[] = [];
  const changes = profileChanges(workspace, async () => {
    removals.push("removed");
  });
  const served = { ...phoneProfile(workspace), ...changes };
  const serve = <T>(
    channel: string,
    input: Schema.ConstraintDecoder<T>,
    run: (value: T, asker: Asker) => unknown,
  ) => {
    const handler = checkedHandler(input, run);
    calls.serve(channel, (raw, asker) => handler(true, raw, asker));
  };
  serve(PHONE_PROFILE.read, Schema.Undefined, served.read);
  serve(PHONE_PROFILE.row, RowIdSchema, served.row);
  serve(PHONE_PROFILE.contact, ProfileChangeInputs.contact, served.contact);
  serve(PHONE_PROFILE.preferences, ProfileChangeInputs.preferences, served.preferences);
  serve(PHONE_PROFILE.job, ProfileChangeInputs.job, served.job);
  serve(PHONE_PROFILE.work, ProfileChangeInputs.work, served.work);
  serve(PHONE_PROFILE.entry, ProfileChangeInputs.entry, served.entry);
  serve(PHONE_PROFILE.study, ProfileChangeInputs.study, served.study);
  serve(PHONE_PROFILE.certification, ProfileChangeInputs.certification, served.certification);
  serve(PHONE_PROFILE.remove, ProfileChangeInputs.remove, served.remove);
  return { served, removals };
}

/** A job with one entry, an entry with no job, a study, a certification, and two CVs. */
async function filled(workspace: Desk["workspace"]) {
  await workspace(saveProfile(PROFILE));
  const add = async (entry: Partial<Entry>) =>
    String(await workspace(addEntry({ ...ROLE, bullets: [], skills: [], ...entry })));
  const job = String(await workspace(addEntry(ROLE)));
  const none = { startDate: null, endDate: null };
  const entry = await add({
    ...none,
    type: "project",
    title: "Night map",
    bullets: ["Drew it."],
    skills: ["Ink"],
    roleId: Number(job),
  });
  const other = await add({ ...none, type: "achievement", org: "Hill Club", title: "Trail map" });
  const study = await add({ type: "education", org: "Northgate College", title: "BSc Geography" });
  const certification = await add({
    ...none,
    type: "certification",
    org: "Map Board",
    title: "Chartered",
    endDate: "2020",
  });
  const cv = { language: "en", title: "", summary: "", template: "modern" };
  const maps = await workspace(
    addCv({ ...cv, name: "Maps", entryIds: [Number(job), Number(entry)] }),
  );
  const teaching = await workspace(addCv({ ...cv, name: "Teaching", entryIds: [Number(study)] }));
  return {
    job,
    entry,
    other,
    study,
    certification,
    maps: String(maps),
    teaching: String(teaching),
  };
}

/** What changes and reads the profile on the computer itself. */
const there = (workspace: Desk["workspace"]) => ({
  now: () => workspace(readProfile),
  shownBy: async (cv: string) =>
    (await workspace(listCvs)).find(({ id }) => String(id) === cv)?.entryIds.map(String),
});

type Made = Pick<Desk, "workspace" | "data"> &
  Awaited<ReturnType<typeof filled>> &
  ReturnType<typeof servedProfile> &
  ReturnType<typeof there> &
  Pick<ReturnType<typeof asks>, "call" | "value"> & {
    readonly whole: () => Promise<PhoneProfile>;
    /** One row as the phone reads it. */
    readonly row: <Kind extends PhoneProfileRow["kind"]>(
      kind: Kind,
      id: string,
    ) => Promise<Extract<PhoneProfileRow, { readonly kind: Kind }>>;
  };

const isKind = <Kind extends PhoneProfileRow["kind"]>(
  row: PhoneProfileRow | null,
  kind: Kind,
): row is Extract<PhoneProfileRow, { readonly kind: Kind }> => row?.kind === kind;

/** Runs `body` with a phone the person allowed and the profile above on the computer. */
export const withPhoneAndProfile = (body: (made: Made) => Promise<void>) =>
  withPhones(async (desk) => {
    const { workspace } = desk;
    const ids = await filled(workspace);
    const calls = servedProfile(desk.calls, workspace);
    const { phone } = await paired(desk, "Rana’s phone");
    const { call, value } = asks(phone);
    await body({
      workspace,
      data: desk.data,
      ...ids,
      ...calls,
      ...there(workspace),
      call,
      value,
      whole: async () => readWhole(await value("getProfile")),
      row: async (kind, id) => {
        const read = readRow(await value("profileRow", id));
        return isKind(read, kind) ? read : assert.fail(`Row ${id} is no ${kind}`);
      },
    });
  });
