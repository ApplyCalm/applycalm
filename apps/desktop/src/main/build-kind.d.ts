/** True in the build the end-to-end tests run. The build script sets it (scripts/build.ts). */
declare const APPLYCALM_TEST_BUILD: boolean;
/** True in the build `bun run desktop:dev` runs (scripts/dev.ts). The build scripts set it. */
declare const APPLYCALM_DEV_BUILD: boolean;
/** True in a build whose Chromium encrypts cookies (scripts/pack-config.ts). The scripts set it. */
declare const APPLYCALM_ENCRYPTS_COOKIES: boolean;
/** The address of ApplyCalm's own server, or nothing in a build that was given none. */
declare const APPLYCALM_SERVER: string;
/**
 * Who brings a newer version of this build: the app, the person, or nobody, as in a copy that is no
 * installer (scripts/pack-config.ts). The scripts set it.
 */
declare const APPLYCALM_UPDATES: "app" | "person" | "nobody";
