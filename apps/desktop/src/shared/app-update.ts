// The app's own update (ARCHITECTURE §9): what Settings' About and the sidebar show of it, and what
// the page asks for. GitHub names the version, so it is checked as data from outside.
import { Schema } from "effect";

/** Where the versions are, for the person's own browser. */
export const RELEASES = "https://github.com/ApplyCalm/applycalm/releases";

const Version = Schema.String.check(
  Schema.isPattern(/^\d{1,6}\.\d{1,6}\.\d{1,6}(?:-[0-9A-Za-z][0-9A-Za-z.-]{0,39})?$/u),
);
export const isVersion = Schema.is(Version);

const numbers = (version: string) => version.split("-", 1).join("").split(".").map(Number);

/** Whether `version` comes after `than`. Two that differ in what follows the numbers count as such. */
export function isAfter(version: string, than: string): boolean {
  const old = numbers(than);
  const apart = numbers(version)
    .map((number, place) => number - (old[place] ?? 0))
    .find((difference) => difference !== 0);
  return apart === undefined ? version !== than : apart > 0;
}

const StepSchema = Schema.Union([
  /** Nobody asked since the app started. */
  Schema.Struct({ kind: Schema.Literals(["idle", "checking", "unanswered"]) }),
  Schema.Struct({ kind: Schema.Literal("newest"), at: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("out"),
    version: Version,
    /** What the last try to bring it did not manage. */
    failed: Schema.optionalKey(Schema.Literals(["download", "install"])),
  }),
  Schema.Struct({
    kind: Schema.Literal("downloading"),
    version: Version,
    percent: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
  }),
  Schema.Struct({ kind: Schema.Literals(["ready", "installing"]), version: Version }),
]);
export type UpdateStep = typeof StepSchema.Type;

const AppUpdateSchema = Schema.Struct({
  current: Schema.String,
  /** Who brings a newer version: the app, or the person from its page. "nobody" looks for none. */
  installs: Schema.Literals(["app", "person", "nobody"]),
  step: StepSchema,
});
export type AppUpdate = typeof AppUpdateSchema.Type;
export const parseAppUpdate = Schema.decodeUnknownSync(AppUpdateSchema);

/** The IPC channels behind `AppUpdateBridge`. */
export const APP_UPDATE_CHANNELS = {
  get: "app-update:get",
  check: "app-update:check",
  download: "app-update:download",
  restart: "app-update:restart",
  openRelease: "app-update:open-release",
  changed: "app-update:changed",
  show: "app-update:show",
} satisfies Record<string, string>;

export interface AppUpdateBridge {
  readonly getAppUpdate: () => Promise<AppUpdate>;
  readonly checkAppUpdate: () => Promise<void>;
  readonly downloadAppUpdate: () => Promise<void>;
  /** Asks first when that would lose work, then ends the app and starts the new version. */
  readonly restartToUpdate: () => Promise<void>;
  /** Opens the newer version's page in the person's browser, or every version's while none is out. */
  readonly openAppRelease: () => Promise<boolean>;
  readonly onAppUpdateChanged: (listener: () => void) => () => void;
  /** The person asked for the update in the app's menu. */
  readonly onShowAppUpdate: (listener: () => void) => () => void;
}
