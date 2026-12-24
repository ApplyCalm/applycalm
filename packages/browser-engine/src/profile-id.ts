// The ids of the browser's profiles (ARCHITECTURE §4.1). The page reads this too, so it imports
// nothing.

/** The profile every person has. Its folder is the one the browser had before there were others. */
export const FIRST_PROFILE = "1";

const ID = /^(?:1|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

/** Whether `id` is the first profile's or one ApplyCalm made, so its folder's name is safe. */
export const isProfileId = (id: string): boolean => ID.test(id);

/** Whether `id` is one ApplyCalm made, and so one the person can remove. */
export const isMadeProfile = (id: string): boolean => id !== FIRST_PROFILE && isProfileId(id);
