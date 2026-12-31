// Every call to ApplyCalm's own server. The apps make their client from this and the private server
// is built from it, so the two cannot drift apart. The server is the person's choice, and nothing
// that works without it may come to need it (AGENTS.md, "The product").
import { Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api";
import { AppVersion, ByKey, Id, VERSION_HEADER } from "./caller.ts";
import { DayOfUse } from "./counts.ts";
import { NoSuchPhone, NotPassedOn, Outdated, TokenGone, TooMany } from "./refusals.ts";
import { LockScreen, Notice, PhoneState, Registered } from "./sent.ts";

const readPaths = Schema.decodeUnknownSync(
  Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.Json)),
);

const Registering = HttpApiGroup.make("registering").add(
  HttpApiEndpoint.post("register", "/v1/phones", {
    success: Registered.pipe(HttpApiSchema.status(201)),
    error: TooMany,
  }).annotate(OpenApi.Description, "A phone gets its id and its key. It says nothing of itself."),
);

const Phone = HttpApiGroup.make("phone")
  .add(
    HttpApiEndpoint.put("setPhone", "/v1/phone", {
      payload: PhoneState,
      success: HttpApiSchema.NoContent,
      error: [Outdated, TooMany],
    }).annotate(
      OpenApi.Description,
      "Where the phone that calls can be told things from now on, and which computers may do that. A computer whose key it names no more cannot reach it.",
    ),
    HttpApiEndpoint.delete("forget", "/v1/phone", {
      success: HttpApiSchema.NoContent,
      error: TooMany,
    }).annotate(
      OpenApi.Description,
      "Deletes all that the server knows of the phone that calls, and the keys of its computers.",
    ),
  )
  .middleware(ByKey);

const REACHES = [NoSuchPhone, TokenGone, TooMany, NotPassedOn] as const;

const ONE_PHONE = { phone: Id };
const ONE_STATUS = { phone: Id, status: Id };

const Sending = HttpApiGroup.make("sending")
  .add(
    HttpApiEndpoint.post("sendNotice", "/v1/phones/:phone/notices", {
      params: ONE_PHONE,
      payload: Notice,
      success: HttpApiSchema.NoContent,
      error: REACHES,
    }).annotate(OpenApi.Description, "Passes a notification on, and keeps none of it."),
    HttpApiEndpoint.put("setLockScreen", "/v1/phones/:phone/lock-screens/:status", {
      params: ONE_STATUS,
      payload: LockScreen,
      success: HttpApiSchema.NoContent,
      error: REACHES,
    }).annotate(
      OpenApi.Description,
      "Changes what this status on the lock screen shows, and keeps none of it. The phone itself starts it.",
    ),
    HttpApiEndpoint.delete("endLockScreen", "/v1/phones/:phone/lock-screens/:status", {
      params: ONE_STATUS,
      success: HttpApiSchema.NoContent,
      error: REACHES,
    }).annotate(
      OpenApi.Description,
      "Takes this status off the lock screen. Where it is refused with TokenGone, it does not stand there any more.",
    ),
  )
  .middleware(ByKey)
  .annotate(
    OpenApi.Description,
    "The server asks the phone's system while the computer waits, for up to 10 seconds. So a computer waits 15 seconds for an answer before it takes a call for lost.",
  );

const Counting = HttpApiGroup.make("counting").add(
  HttpApiEndpoint.post("countDay", "/v1/days-of-use", {
    payload: DayOfUse,
    success: HttpApiSchema.NoContent,
    error: TooMany,
  }).annotate(
    OpenApi.Description,
    "Adds one computer's day of use to the sums of that day. It takes no key and says nothing of who calls, and the server keeps the sums alone.",
  ),
);

/** Middleware asks for this header, which the description of a call otherwise leaves out. */
const versionHeader = {
  name: VERSION_HEADER,
  in: "header",
  required: true,
  schema: { type: "string" },
};
const withVersion = OpenApi.Transform.of(({ paths, ...rest }) => ({
  ...rest,
  paths: Object.fromEntries(
    Object.entries(readPaths(paths)).map(([path, item]) => [
      path,
      { parameters: [versionHeader], ...item },
    ]),
  ),
}));

export class Api extends HttpApi.make("applycalm")
  .add(Registering)
  .add(Phone)
  .add(Sending)
  .add(Counting)
  .middleware(AppVersion)
  .annotate(OpenApi.Title, "ApplyCalm's own server")
  .annotate(OpenApi.Version, "1")
  .annotate(OpenApi.Transform, withVersion)
  .annotate(
    OpenApi.Description,
    "Optional. ApplyCalm works without it, and sends it nothing before the person turned it on. Every call names the app's version in the header applycalm-version.",
  ) {}
