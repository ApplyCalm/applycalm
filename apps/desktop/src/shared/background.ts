// How much ApplyCalm does by itself that nobody waits for, as T3 Code's background activity: its
// three profiles, or the person's own rules. What the person asked for never goes by these.
import { Schema } from "effect";

export const PROFILES = ["balanced", "performance", "battery-saver"] as const;
export type Profile = (typeof PROFILES)[number];

/** The days between two checks of a job, never fewer than one. With 0, only opening it asks. */
export const CHECK_DAYS = [1, 3, 7, 0] as const;

const Rules = Schema.Struct({
  /** What holds such work back: a locked screen, low power mode, or running on battery. */
  locked: Schema.Boolean,
  lowPower: Schema.Boolean,
  battery: Schema.Boolean,
  checkDays: Schema.Literals(CHECK_DAYS),
});
export type BackgroundRules = typeof Rules.Type;

/** A profile by its name, or the person's own rules. */
export const BackgroundChoice = Schema.Union([Schema.Literals(PROFILES), Rules]);
export type BackgroundChoice = typeof BackgroundChoice.Type;

// The switches are T3 Code's own for each profile.
const RULES: Readonly<Record<Profile, BackgroundRules>> = {
  balanced: { locked: true, lowPower: true, battery: false, checkDays: 1 },
  performance: { locked: true, lowPower: false, battery: false, checkDays: 1 },
  "battery-saver": { locked: true, lowPower: true, battery: true, checkDays: 3 },
};

export const rulesOf = (choice: BackgroundChoice): BackgroundRules =>
  typeof choice === "string" ? RULES[choice] : choice;

export const sameRules = (one: BackgroundRules, other: BackgroundRules): boolean =>
  one.locked === other.locked &&
  one.lowPower === other.lowPower &&
  one.battery === other.battery &&
  one.checkDays === other.checkDays;

/** The profile whose rules these are, or the rules themselves when no profile has them. */
export const choiceOfRules = (rules: BackgroundRules): BackgroundChoice =>
  PROFILES.find((profile) => sameRules(RULES[profile], rules)) ?? rules;

/** What the computer tells of itself now. What it does not tell is undefined. */
const Power = Schema.Struct({
  locked: Schema.optional(Schema.Boolean),
  onBattery: Schema.optional(Schema.Boolean),
  lowPower: Schema.optional(Schema.Boolean),
  /** Too hot to take on more, whatever the rules say. */
  hot: Schema.optional(Schema.Boolean),
  /** No network, so no site would answer. */
  offline: Schema.optional(Schema.Boolean),
});
export type PowerState = typeof Power.Type;
export const readPower: (value: unknown) => PowerState = Schema.decodeUnknownSync(Power);

/** Whether work that nobody waits for waits now. What is not known holds nothing back. */
export const waitsNow = (rules: BackgroundRules, power: PowerState): boolean =>
  power.hot === true ||
  power.offline === true ||
  (rules.locked && power.locked === true) ||
  (rules.lowPower && power.lowPower === true) ||
  (rules.battery && power.onBattery === true);
