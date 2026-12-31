// Where the server is and how a call names its app, without the client of its calls. The phone app
// needs these as it starts.
import { Schema } from "effect";

/** The header in which every call says which version of the app makes it. */
export const VERSION_HEADER = "applycalm-version";

// Names go over this line, so it is encrypted wherever it leaves the person's own network.
const OWN = [
  /^(?:localhost|\[::1\]|(?:127|10)(?:\.\d+){3}|192\.168(?:\.\d+){2})$/u,
  /^172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2}$/u,
  // Tailscale's, 100.64.0.0/10.
  /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d+){2}$/u,
];
const safe = ({ protocol, hostname }: URL) =>
  protocol === "https:" || (protocol === "http:" && OWN.some((own) => own.test(hostname)));

/** Where a server is. A build names it, and never a person or a phone. */
const Address = Schema.URLFromString.check(
  Schema.makeFilter(safe, {
    message: "The server's address starts with https, or is of this network",
  }),
);

/** The address in `text`, or undefined for a build that was given none. */
export const addressOf = (text: string | undefined): string | undefined =>
  text === undefined || text === "" ? undefined : Schema.decodeUnknownSync(Address)(text).origin;
