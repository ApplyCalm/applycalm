// What a build of the app is given for notifications (docs/DEVELOPERS.md, "Building the phone app").
// The bundler writes both into the code, and app.config.ts reads them for the phone's system.

/** The address of ApplyCalm's own server, as it was given. A build without one never calls it. */
export const SERVER = process.env["EXPO_PUBLIC_APPLYCALM_SERVER"] ?? "";

/** Whether Apple's service for released apps gives this one its address, or the one for tests. */
export const RELEASED = process.env["EXPO_PUBLIC_APPLYCALM_PUSH"] === "production";
