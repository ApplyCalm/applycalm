// What the packages would ask Android for, and the app has no use for.

/** For a number on the app's icon, which each maker of phones has a permission of its own for. */
const BADGES = [
  "android.permission.READ_APP_BADGE",
  "com.anddoes.launcher.permission.UPDATE_COUNT",
  "com.android.launcher.permission.INSTALL_SHORTCUT",
  "com.android.launcher.permission.READ_SETTINGS",
  "com.android.launcher.permission.UNINSTALL_SHORTCUT",
  "com.android.launcher.permission.WRITE_SETTINGS",
  "com.htc.launcher.permission.READ_SETTINGS",
  "com.htc.launcher.permission.UPDATE_SHORTCUT",
  "com.huawei.android.launcher.permission.CHANGE_BADGE",
  "com.huawei.android.launcher.permission.READ_SETTINGS",
  "com.huawei.android.launcher.permission.WRITE_SETTINGS",
  "com.majeur.launcher.permission.UPDATE_BADGE",
  "com.oppo.launcher.permission.READ_SETTINGS",
  "com.oppo.launcher.permission.WRITE_SETTINGS",
  "com.sec.android.provider.badge.permission.READ",
  "com.sec.android.provider.badge.permission.WRITE",
  "com.sonyericsson.home.permission.BROADCAST_BADGE",
  "com.sonymobile.home.permission.PROVIDER_INSERT_BADGE",
  "me.everything.badger.permission.BADGE_COUNT_READ",
  "me.everything.badger.permission.BADGE_COUNT_WRITE",
];

/** What Google's part needs to show a notification and to be woken for one. */
const FOR_GOOGLE = [
  "android.permission.POST_NOTIFICATIONS",
  "android.permission.WAKE_LOCK",
  "com.google.android.c2dm.permission.RECEIVE",
];

/** The permissions left out of the app. One that is not `served` by ApplyCalm's own server shows no
 * notifications. */
export const leftOut = (served: boolean): string[] => [
  "android.permission.READ_EXTERNAL_STORAGE",
  // For notifications of the phone's own that wait for a time, of which the app has none.
  "android.permission.RECEIVE_BOOT_COMPLETED",
  "android.permission.SYSTEM_ALERT_WINDOW",
  "android.permission.VIBRATE",
  "android.permission.WRITE_EXTERNAL_STORAGE",
  ...BADGES,
  ...(served ? [] : FOR_GOOGLE),
];
