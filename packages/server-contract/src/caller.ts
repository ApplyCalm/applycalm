// Who calls. A handler asks for `Caller` and never reads a key itself, so another way to say who
// calls can stand beside the key later without a change to any handler.
import { Context, Schema } from "effect";
import { HttpApiMiddleware, HttpApiSecurity } from "effect/http-api";
import { AppTooOld, KeyRefused } from "./refusals.ts";

/** A name in a path, such as a random one, that says nothing of what it names. */
export const Id = Schema.String.check(Schema.isPattern(/^[\w-]{1,64}$/u));

/** 32 random bytes in base64url, which print as `<redacted>`. The server keeps only their hash. */
export const DeviceKey = Schema.RedactedFromValue(
  Schema.String.check(Schema.isPattern(/^[\w-]{43}$/u)),
);

export class Caller extends Context.Service<
  Caller,
  { readonly device: string; readonly kind: "phone" | "computer" }
>()("@applycalm/server-contract/Caller") {}

/** The key of the phone or the computer that calls, as a bearer token. */
export class ByKey extends HttpApiMiddleware.Service<
  ByKey,
  { provides: Caller; requires: never }
>()("@applycalm/server-contract/ByKey", {
  requiredForClient: true,
  security: { key: HttpApiSecurity.bearer },
  error: KeyRefused,
}) {}

/** The header in which every call says which version of the app makes it. */
export const VERSION_HEADER = "applycalm-version";

/** Refuses an app that is too old, so it can ask the person to update. */
export class AppVersion extends HttpApiMiddleware.Service<AppVersion>()(
  "@applycalm/server-contract/AppVersion",
  { requiredForClient: true, error: AppTooOld },
) {}
