// What a page's downloads may take (ARCHITECTURE §4.5): the main process holds to these, and the
// feed names them when one stops a download.

/** The most megabytes one file may have. */
export const DOWNLOAD_MEGABYTES = 100;
/** How many downloads may come at once. */
export const DOWNLOADS_AT_ONCE = 3;
/** How many downloads an application's pages may start while the app runs. */
export const DOWNLOADS_A_LAUNCH = 100;
