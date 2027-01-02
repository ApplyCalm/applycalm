// What the command line tool writes for a person, in the language of the app's own screens.
import type { PastStep } from "@applycalm/core/phone-link/job";
import type { i18n, TFunction } from "i18next";
import { SOURCE_LANGUAGE, type Language } from "../../shared/languages.ts";
import type { Status } from "../../shared/applications.ts";
import { SENT_MAX } from "../../shared/sent-job.ts";
import type { Settings } from "../../shared/settings.ts";
import { aboutWords, noticeWords } from "../notice-words.ts";
import type { Entry, ShownEntry } from "./entries.ts";
import { inLine } from "./plain.ts";
import { TOOL, USAGE } from "./words.ts";

/** The person's language, its messages and how it writes a date. */
export interface Speech {
  readonly t: TFunction;
  readonly language: Language;
  readonly digits: NonNullable<Settings["digits"]>;
}

export const speechOf = (text: i18n, { language, digits }: Settings): Speech => ({
  t: text.t,
  language: language ?? SOURCE_LANGUAGE,
  digits: digits ?? "latn",
});

const statusWords = (t: TFunction): Readonly<Record<Status, string>> => ({
  inbox: t("status.inbox"),
  inProgress: t("status.inProgress"),
  needsYou: t("status.needsYou"),
  ready: t("status.ready"),
  applied: t("status.applied"),
  interview: t("status.interview"),
  offer: t("status.offer"),
  archived: t("status.archived"),
});

const stepWords = (t: TFunction): Readonly<Record<PastStep, string>> => ({
  foundJob: t("feed.foundJob"),
  openedJob: t("feed.openedJob"),
  readJob: t("feed.readJob"),
  foundApplyPage: t("feed.foundApplyPage"),
  foundBoardForm: t("feed.foundBoardForm"),
  wroteCv: t("feed.wroteCv"),
  filled: t("feed.filledFields"),
  attachedCv: t("feed.attachedCv"),
  ready: t("feed.stoppedBeforeSubmit"),
  choseCv: t("commandLine.choseCv"),
  askedCvChanges: t("commandLine.askedCvChanges"),
  savedCv: t("commandLine.savedCv"),
  answered: t("commandLine.answered"),
  leftBlank: t("commandLine.leftBlank"),
  siteConfirmed: t("commandLine.siteConfirmed"),
  siteRefused: t("commandLine.siteRefused"),
  boardConfirmed: t("commandLine.boardConfirmed"),
  boardRefused: t("commandLine.boardRefused"),
  notPortal: t("commandLine.notPortal"),
  framedConfirmed: t("commandLine.framedConfirmed"),
  framedRefused: t("commandLine.framedRefused"),
  arrived: t("commandLine.arrived"),
  markedApplied: t("commandLine.markedApplied"),
});

/** `lines` below `first`, set in as far as its number is long, so Arabic starts each at its side. */
const under = (number: number, first: string, lines: readonly string[]): string[] => {
  const gap = " ".repeat(String(number).length + 2);
  return [`${number}  ${first}`, ...lines.map((line) => (line === "" ? "" : `${gap}${line}`))];
};

/** An application by its name, with its status and what it needs from the person, a line each. */
function entryLines({ t, language }: Speech, entry: Entry, more: readonly string[] = []) {
  const named = {
    role: inLine(entry.role ?? "", language),
    company: inLine(entry.company ?? "", language),
  };
  const needs = entry.needs === null ? [] : [noticeWords(t, entry.needs, named).title];
  return under(entry.number, aboutWords(t, named), [
    statusWords(t)[entry.status],
    ...needs,
    ...more,
  ]);
}

export const listLines = (speech: Speech, entries: readonly Entry[]): string[] =>
  entries.length === 0
    ? [speech.t("commandLine.empty")]
    : entries.flatMap((entry, at) => [...(at === 0 ? [] : [""]), ...entryLines(speech, entry)]);

/** How far `entry` has come, where neither its status nor what it needs says so. */
function stageWords({ t }: Speech, { stage, status, needs }: ShownEntry): string[] {
  if (stage === "goingOn" && status === "inProgress") return [t("commandLine.working")];
  if (stage === "waits") return [t("line.waits")];
  if (stage === "cutOff") return [t("run.endedWhy.cutOff")];
  if (stage === "stopped") return [t("commandLine.stopped")];
  if (stage !== "needsYou" || needs !== null) return [];
  return [t("commandLine.standsStill", { product: t("product") })];
}

/** What a wait ends with: the application, and how far it came. */
export const stageLines = (speech: Speech, entry: ShownEntry): string[] =>
  entryLines(speech, entry, stageWords(speech, entry));

/** The line for a fact of the record, or none when the record does not have it. */
const fact = (value: string | null, line: (value: string) => string) =>
  value === null ? [] : [line(value)];

/** One application, with the facts of its record that it has and its last steps. */
export function showLines(speech: Speech, entry: ShownEntry): string[] {
  const { t, language, digits } = speech;
  const dates = new Intl.DateTimeFormat(`${language}-u-nu-${digits}`, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const when = (at: string) => dates.format(new Date(at));
  const about = [
    ...stageWords(speech, entry),
    ...fact(entry.location, (place) => t("commandLine.place", { place: inLine(place, language) })),
    ...fact(entry.link, (link) =>
      t("commandLine.link", { link: inLine(link, language, SENT_MAX) }),
    ),
    ...fact(entry.savedAt, (at) => t("commandLine.saved", { when: when(at) })),
    ...fact(entry.appliedAt, (at) => t("commandLine.applied", { when: when(at) })),
    ...fact(entry.changedAt, (at) => t("commandLine.changed", { when: when(at) })),
  ];
  const words = stepWords(t);
  const past = entry.steps.flatMap(({ what, about: of, at }) => [
    "",
    words[what],
    ...(of === undefined ? [] : [inLine(of, language)]),
    when(at),
  ]);
  return entryLines(speech, entry, [
    ...about,
    ...(past.length === 0 ? [] : ["", t("commandLine.past"), ...past]),
  ]);
}

const command = (usage: string, ...says: readonly string[]) => [
  "",
  `${TOOL} ${usage}`,
  ...says.map((line) => `    ${line}`),
];
const code = (number: number, says: string) => `${number}  ${says}`;

/** Commands that read a file as it is, in the command prompt of Windows and in PowerShell alike. */
export const BY_FILE = {
  start: `cmd /c "${TOOL} start - < link.txt"`,
  send: (application: string) => `cmd /c "${TOOL} send ${application} - < message.txt"`,
} as const;

/**
 * What the tool can do, with each command on a line of its own, which reads left to right. A
 * terminal that `rereads` words gives a link and a text on standard input alone.
 */
export function helpLines({ t }: Speech, rereads: boolean): string[] {
  const product = t("product");
  const wait = t("commandLine.wait");
  return [
    t("commandLine.about", { product }),
    ...command(USAGE.list, t("commandLine.list"), t("commandLine.json")),
    ...command(USAGE.show, t("commandLine.show"), t("commandLine.json")),
    ...(rereads ? [] : command(USAGE.start, t("commandLine.start"), wait)),
    ...command(USAGE.startInput, t("commandLine.startInput"), ...(rereads ? [wait] : [])),
    ...(rereads ? [] : command(USAGE.send, t("commandLine.send"))),
    ...command(USAGE.sendInput, t("commandLine.sendInput")),
    "",
    t("commandLine.codes"),
    code(CODES.ready, t("commandLine.codeReady")),
    code(CODES.failed, t("commandLine.codeFailed")),
    code(CODES.needsYou, t("commandLine.codeNeedsYou")),
    code(CODES.stopped, t("commandLine.codeStopped")),
    code(CODES.refused, t("commandLine.codeRefused")),
  ];
}

/** The tool's exit codes. 0 to 2 mean what they mean in T3 Code's `t3 thread --wait`. */
export const CODES = { ready: 0, failed: 1, needsYou: 2, stopped: 3, refused: 4 } as const;
