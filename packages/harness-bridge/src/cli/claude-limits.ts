// The person's usage limits as Claude Code's lines tell of them, and whether a turn ended at one,
// as T3 Code's Claude adapter reads them.
import { Option, Schema } from "effect";
import { latestOf, type Limit, limitOf, type LimitWindow, secondsAt } from "../usage-limits.ts";

const Maybe = <S extends Schema.Top>(value: S) => Schema.optionalKey(Schema.NullOr(value));
const Info = Schema.Struct({
  status: Schema.String,
  rateLimitType: Maybe(Schema.String),
  utilization: Maybe(Schema.Number),
  resetsAt: Maybe(Schema.Number),
  overageStatus: Maybe(Schema.String),
  isUsingOverage: Maybe(Schema.Boolean),
  overageInUse: Maybe(Schema.Boolean),
});
type Info = typeof Info.Type;
const infoIn = Schema.decodeUnknownOption(Schema.Struct({ rate_limit_info: Info }));

/** The parts of a line that can speak of a limit. */
export interface LimitLine {
  readonly type: string;
  readonly subtype?: string;
  readonly is_error?: boolean;
  readonly error?: unknown;
  readonly api_error_status?: unknown;
  readonly api_error_params?: unknown;
  readonly terminal_reason?: string | null;
  readonly result?: unknown;
}

const MINUTES = new Map([
  ["five_hour", 300],
  ["seven_day", 10080],
]);

/** Whether the person pays for usage on top of the plan, which goes on past the limit. */
const paid = (info: Info): boolean =>
  info.overageStatus?.startsWith("allowed") === true ||
  info.isUsingOverage === true ||
  info.overageInUse === true;

/** Whether the limit stops the turn. */
const blocks = (info: Info): boolean => info.status === "rejected" && !paid(info);

function windowOf(info: Info): readonly LimitWindow[] {
  const minutes = MINUTES.get(info.rateLimitType ?? "");
  const used = info.utilization ?? (info.status === "rejected" ? 1 : undefined);
  if (minutes === undefined || used === undefined) return [];
  const resetsAt = secondsAt(info.resetsAt);
  const usedPercent = Math.min(100, Math.max(0, used * 100));
  return [
    {
      minutes,
      usedPercent,
      ...(resetsAt === undefined ? {} : { resetsAt }),
      ...(paid(info) ? { goesOn: true as const } : {}),
    },
  ];
}

const REASONS: readonly unknown[] = [undefined, null, "api_error", "blocking_limit"];
const isRefusal = (line: LimitLine) => line.type === "assistant" && line.error === "rate_limit";
const isBusy = (status: unknown) => status === 429;

export function claudeLimits() {
  const known = new Map<string, Info>();
  let refused: string | undefined;
  const keep = (value: unknown) => {
    const info = Option.getOrUndefined(infoIn(value))?.rate_limit_info;
    if (info) known.set(info.rateLimitType ?? "", info);
    return info ? windowOf(info) : [];
  };
  const resets = () => latestOf([...known.values()].filter(blocks).map((info) => info.resetsAt));
  return {
    /** The limits `line` tells of, which a refused reply can hold too. */
    hear(line: LimitLine): readonly LimitWindow[] {
      if (line.type === "rate_limit_event") return keep(line);
      return isRefusal(line) ? keep(line.api_error_params) : [];
    },
    /** Whether the reply `words` is Claude Code's own note that the limit is reached. */
    refuses(line: LimitLine, words: string): boolean {
      refused = isRefusal(line) ? words : undefined;
      return refused !== undefined;
    },
    /** The limit the turn ended at by its last `line`, or nothing when none did. */
    reached(line: LimitLine): Limit | undefined {
      const ended = line.subtype === "success" && line.is_error === false;
      if (ended && refused === undefined) return undefined;
      const heard = refused !== undefined || [...known.values()].some(blocks);
      const status = line.api_error_status ?? 429;
      const fits = line.subtype !== "success" || isBusy(status);
      const limited = isBusy(line.api_error_status) || (heard && fits);
      if (!limited || !(isBusy(line.api_error_status) || REASONS.includes(line.terminal_reason)))
        return undefined;
      const words = typeof line.result === "string" ? line.result : "";
      return limitOf(refused?.trim() || words, resets());
    },
  };
}
