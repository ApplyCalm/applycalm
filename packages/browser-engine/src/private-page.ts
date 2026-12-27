// The pages whose list no agent reads, whoever's site they are on (ARCHITECTURE §6.6): messages, the
// person's network and their account. They are told by the words sites use in such an address, so
// no site is named here.

// Each stands for a whole part of an address, so a job called "account-manager" is none of them.
const ALWAYS = new Set(
  [
    "messages message messaging inbox chat chats conversations mailbox mail notifications alerts",
    "mynetwork my-network connections contacts friends invitations",
    "login log-in signin sign-in signup sign-up auth oauth sso password checkpoint verify logout",
    "settings preferences security billing payment payments checkout wallet",
    "nachrichten posteingang einstellungen anmelden konto benachrichtigungen",
    "messagerie parametres connexion compte mensajes ajustes configuracion cuenta mensagens conta",
    "messaggi impostazioni berichten instellingen wiadomosci ustawienia mesajlar ayarlar",
    "الرسائل رسائل رسائلي الإشعارات الاشعارات الإعدادات الاعدادات حسابي الحساب شبكتي",
    "сообщения настройки 消息 设置 メッセージ 設定 메시지 설정",
  ]
    .join(" ")
    .split(" "),
);
// A site may keep its jobs under one of these, as an employer's profile page does.
const UNLESS_JOBS = new Set(
  "account accounts profile me feed network user users dashboard".split(" "),
);
const JOBS =
  /job|career|vacanc|position|opening|recruit|stelle|karriere|emploi|empleo|vagas|lavoro|وظ|عمل|ваканс|职位|求人|채용/u;
const HOSTS = new Set(
  "mail webmail inbox messages account accounts myaccount login signin auth sso id".split(" "),
);

const partsIn = (path: string): string[] =>
  path
    .split("/")
    .map((part) => {
      try {
        return decodeURIComponent(part).toLowerCase();
      } catch {
        // A part no text was written as is no word of a site either.
        return "";
      }
    })
    .filter((part) => part !== "");

/** Whether `address` is one of a site's messages, network or account pages. */
export function isPrivatePage(address: string): boolean {
  const { hostname, pathname, hash } = new URL(address);
  if (HOSTS.has(hostname.split(".")[0] ?? "")) return true;
  // Some sites keep their whole address after the "#".
  const parts = partsIn(`${pathname}/${/^#!?\//.test(hash) ? hash.replace(/^#!?/, "") : ""}`);
  if (parts.some((part) => ALWAYS.has(part))) return true;
  return parts.some((part) => UNLESS_JOBS.has(part)) && !parts.some((part) => JOBS.test(part));
}
