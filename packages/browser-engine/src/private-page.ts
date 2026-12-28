// The pages whose list no agent reads, whoever's site they are on (ARCHITECTURE §6.6): messages, the
// person's network and their account, and other people's own pages. They are told by the words sites
// use in an address and the names of three chats, and no address can tell every one.

const wordsIn = (...lines: readonly string[]) => new Set(lines.join(" ").split(" "));

// Each stands for a whole part of an address, so a job called "account-manager" is none of them.
const ALWAYS = wordsIn(
  "messages message messaging inbox chat chats conversations mailbox mail notifications alerts",
  "mynetwork network connections contacts friends invitations",
  "login signin signup auth oauth sso password checkpoint verify logout",
  "log-in sign-in sign-up settings preferences security billing payment payments checkout wallet",
  "nachrichten posteingang einstellungen anmelden konto benachrichtigungen",
  "messagerie parametres connexion compte mensajes ajustes configuracion cuenta mensagens conta",
  "messaggi impostazioni berichten instellingen wiadomosci ustawienia mesajlar ayarlar",
  "الرسائل رسائل رسائلي الإشعارات الاشعارات الإعدادات الاعدادات حسابي الحساب شبكتي",
  "сообщения настройки 消息 设置 メッセージ 設定 메시지 설정",
);
// A site may keep its jobs under one of these, as an employer's profile page does.
const ACCOUNT = wordsIn("account accounts myaccount profile me feed user users dashboard people");
// Of those, and beside them, what is no page about the person who reads it (ownPageRefused).
const NOT_ABOUT = wordsIn(
  "account accounts myaccount feed dashboard search activity posts comments recent-activity authwall",
);
// What stands where a person's name would, and names a kind of page.
const NO_NAME = wordsIn("view show edit details index public page id home about overview search");
// Work an employer hires for, so right below a part that means jobs each is the name of a list.
const FIELDS = wordsIn("security billing payment payments checkout wallet network accounts people");
// The part after one of these is a person's name.
const NAMED = wordsIn("in u user users person people member members profile profiles");
// Whole words, as "jobseeker" and "recruiter" stand for a person and their account.
const JOBS = wordsIn(
  "job jobs jobsearch career careers vacancy vacancies position positions opening openings",
  "job-search all-jobs open-jobs open-positions job-openings",
  "stelle stellen stellenangebote jobsuche karriere emploi emplois empleo empleos vaga vagas lavoro",
  "وظيفة وظائف الوظائف عمل вакансия вакансии",
);
// These are written without a space between words.
const JOBS_UNSPACED = /职位|求人|채용/u;
const STARTS_UNSPACED = /^(?:职位|求人|채용)/u;
// The words sites put around one of the words above, as in "my-messages".
const AROUND = wordsIn("my your all new center centre overview list view page index home");
// What a site calls the part of its address that says which of its pages is open. Any other holds
// what the person searched for, and a search for "security" is no account page.
const PAGES = wordsIn("page view tab section screen module route path action area menu");
const MAIL = wordsIn("mail webmail mailbox inbox messages messenger chat login signin auth sso");
// Sites that are a mailbox or a chat as a whole. One may keep its own jobs beside that.
const CHATS = wordsIn("messenger whatsapp telegram");
const ACCOUNTS = wordsIn("account accounts myaccount profile profiles");

/** The parts of a path in small letters, without the ending of a file. */
const partsIn = (path: string): string[] =>
  path
    .split("/")
    .map((part) => {
      try {
        return decodeURIComponent(part)
          .toLowerCase()
          .replace(/\.[a-z]{2,5}$/, "");
      } catch {
        // A part no text was written as is no word of a site either.
        return "";
      }
    })
    .filter((part) => part !== "");

/** Whether `part` is one of `words`, alone or among those that only stand around it. */
function isOne(part: string, words: ReadonlySet<string>): boolean {
  // "my" also stands in one word with the next, as in "mysettings".
  const has = (word: string) => words.has(word) || words.has(word.replace(/^my/, ""));
  if (has(part)) return true;
  const rest = part.split(/[-_]/).filter((word) => !AROUND.has(word));
  return rest.length > 0 && rest.every(has);
}

/** Whether `part` is the word for jobs, or starts with one written on without a space. */
const isJobs = (part: string | undefined): boolean =>
  part !== undefined && (JOBS.has(part) || STARTS_UNSPACED.test(part));

/** Whether `part` names jobs among other words, as in "open-positions". */
const namesJobs = (part: string): boolean =>
  part.split(/[-_]/).some(isJobs) || JOBS_UNSPACED.test(part);

/** Whether `part` starts with the word for jobs, as a person's name may end in one. */
const startsWithJobs = (part: string): boolean => isJobs(part.split(/[-_]/)[0]);

/** Whether `parts` lead to one person's own page, as in /in/rana-example or /@rana. */
const isPersons = (parts: readonly string[]): boolean =>
  parts.some((part, at) => {
    if (part.startsWith("@")) return true;
    const name = parts[at + 1];
    // "in" is India to some sites, whose next part is a language, a search or its jobs.
    if (!NAMED.has(part) || name === undefined || /^(?:.{1,2}|search)$/.test(name)) return false;
    // An employer's profile may hold its jobs, and a person may call themselves a recruiter.
    return !parts.slice(at + 1).some(startsWithJobs);
  });

/**
 * The part of `address` that names the person its page is about, or undefined when none does, or when
 * more than that part tells one page from another.
 */
export function personIn(address: string): string | undefined {
  const { pathname, search, hash } = new URL(address);
  if (search !== "" || hash !== "") return undefined;
  const parts = partsIn(pathname);
  const at = parts.findIndex((part) => part.startsWith("@") || NAMED.has(part));
  const [kind, name] = [parts[at], parts[at + 1]];
  if (kind === undefined) return undefined;
  if (kind.startsWith("@")) return kind;
  // "in" is India to some sites, whose next part is a language.
  if (name === undefined || /^\p{L}{1,2}$/u.test(name) || NO_NAME.has(name)) return undefined;
  return `${kind}/${name}`;
}

const isOff = (part: string) => isOne(part, ALWAYS) || isOne(part, NOT_ABOUT);

/**
 * Whether `address` is no page a person has about themselves: messages, their network, an account,
 * a search or a list of posts. Whose profile it is no address tells, so the person says that.
 */
export function ownPageRefused(address: string): boolean {
  const { hostname, pathname, hash, origin, searchParams } = new URL(address);
  const inside = /^#!?(\/.*)$/.exec(hash)?.[1];
  if (inside !== undefined && URL.canParse(inside, origin)) {
    if (ownPageRefused(new URL(inside, origin).href)) return true;
  }
  const hosts = hostname.split(".").slice(0, -2);
  if (hosts.some((host) => MAIL.has(host) || NOT_ABOUT.has(host))) return true;
  if (hostname.split(".").some((host) => CHATS.has(host))) return true;
  const named = [...searchParams].filter(([name]) => PAGES.has(name.toLowerCase()));
  return [pathname, ...named.map(([, value]) => value)].some((path) => partsIn(path).some(isOff));
}

/** Whether `parts` lead to a private page. On a host `ofJobs` they stand below the word for jobs. */
function isPrivatePath(parts: readonly string[], ofJobs = false): boolean {
  // Below the list itself comes a page of its own, such as "/jobs/billing/invoices".
  const isField = (part: string, at: number) =>
    FIELDS.has(part) && (at === 0 ? ofJobs : isJobs(parts[at - 1])) && at === parts.length - 1;
  const account = parts.some(
    (part, at) =>
      isOne(part, ACCOUNT) && !isField(part, at) && !parts.slice(at + 1).some(namesJobs),
  );
  if (account || (!isJobs(parts[0]) && isPersons(parts))) return true;
  return parts.some((part, at) => isOne(part, ALWAYS) && !isField(part, at));
}

/** Whether `address` is one of a site's messages, network, account or people's pages. */
export function isPrivatePage(address: string): boolean {
  const { hostname, pathname, hash, origin, searchParams } = new URL(address);
  // Some sites keep the address of their pages after the "#".
  const inside = /^#!?(\/.*)$/.exec(hash)?.[1];
  if (inside !== undefined && URL.canParse(inside, origin)) {
    if (isPrivatePage(new URL(inside, origin).href)) return true;
  }
  // The name of the site itself says nothing, and neither does a country's two letters.
  const hosts = hostname.split(".").slice(0, -2);
  if (hosts.some((host) => MAIL.has(host))) return true;
  const parts = partsIn(pathname);
  const ofJobs = hosts.some(isJobs);
  const chat = hostname.split(".").some((host) => CHATS.has(host));
  if (chat && !ofJobs && !parts.some(namesJobs)) return true;
  if (hosts.some((host) => ACCOUNTS.has(host)) && !parts.some(namesJobs)) return true;
  const named = [...searchParams].filter(([name]) => PAGES.has(name.toLowerCase()));
  return isPrivatePath(parts, ofJobs) || named.some(([, value]) => isPrivatePath(partsIn(value)));
}
