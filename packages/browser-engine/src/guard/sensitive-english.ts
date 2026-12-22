// The English words by which the guard knows a field only the person fills (ARCHITECTURE §4.4),
// matched after `plainWords` in sensitive.ts, and CAPITALS as the page wrote them.

// English, matched in lower case. A passport or licence counts only by its number, so a question
// whether the person has one stays the agent's, as does an ID an employer or a school gives.
export const ENGLISH = [
  /\bpass(?:word|code|phrase)\b/,
  /\b(?:date|day|month|year|dd|mm|yy(?:yy)?) of (?:your )?birth\b/,
  /\bbirth ?(?:date|day|month|year|dd|mm|yy(?:yy)?)\b/,
  /\bd(?:\.?o\.?b|\.? o\.? b)\b/,
  // An age asked by a day, a month and a year is a date of birth.
  /^(?:your )?age (?:day|month|year|date|dd|mm|yy(?:yy)?)$/,
  /\b(?:social security|social insurance|national insurance)\b/,
  /\b(?:ssn|itin|nino|qid|iqama|ppsn|cnic|tfn|bvn)\b|\bn\.?i\.? ?(?:number|no\b|#)|\bfin (?:number|no\b|#)|\bcpr (?:number|no\b|#)(?!.{0,200}\b(?:first aid|certification))/,
  /\bs\.?s\.? ?(?:#|no\b|number)|\bs\.?s\.?n\b|\bsoc(?:ial)?\.? sec(?:urity)?\.? (?:no\b|number|#)/,
  /\b(?:sin|tin) (?:number|no\.|#)/,
  /\bwhen were you born\b|\bborn on\b|\byear born\b|\blast (?:4|four)(?: digits)? of (?:your )?social\b/,
  /\bnational (?:id(?:entity|entification)?|number)\b/,
  /\bpersonal (?:id|identity|identification)\b/,
  /\b(?:gov(?:ernment|'?t|\.)?|state|civil|emirates|qatari?|uae|emirati|saudi|kuwaiti?|omani?|bahraini?|egyptian|jordanian)(?: issued)?(?: photo)? id\b|\beid (?:number|no\b|#)/,
  /\btax(?:payer)? (?:id|identification|file|number|reference|registration|no\.|#)|(?<!\b(?:experience|knowledge|familiarity|expertise|understanding|background|work|worked|working|advis(?:e|ed|ing)|consult(?:ed|ing)?|explain(?:ed|ing)?|taught|teach(?:ing)?)(?: [^ .?]+){0,3} (?:with|of|on|about|in|under) the )\btax code\b|\btaxpayer code\b/,
  /\b(?:identity|identification) (?:card|number|document|no\.|#)/,
  /(?<!\b(?:employee|student|candidate|applicant|application|referral|reference|requisition|staff|member|badge|job|vacancy|position|posting|opening) )\bi\.?d\.?(?: document)?(?: (?:card|number|no\.)| ?#)/,
  /\b(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit|travel document)(?: document)? ?(?:number|num\b|nr\b|no\.|#|id\b)/,
  /\bnumber (?:(?:as )?(?:it )?(?:shown|printed|written|found|given|that appears|appears) )?(?:on|in) (?:your |the )?(?:passport|driv(?:er'?s?|ing) licen[cs]e|residence permit|travel document|id card)\b/,
  /\balien (?:registration )?(?:number|no\b|#)|\b(?:uscis|brp) ?(?:number|no\b|#)/,
  /\biban\b/,
  /\bbank(?:ing)? (?:account|details|information|info|name|code|branch)\b|\bdeposit branch\b/,
  /\byour bank\b|\b(?:checking|chequing|savings|deposit) account\b/,
  // A social site's account, and a card an employer, a school or a shop gives, have no bank's number.
  /\b(?:(?<!\b(?:twitter|github|gitlab|linkedin|instagram|facebook|social media|email) )account|(?<!\b(?:employee|staff|student|library|membership|loyalty|gift|rewards?) )card|routing|transit) ?(?:number|num\b|nr\b|no\.|#)/,
  /\bacct?\.? ?(?:number|num\b|no\b|#)|\baba(?: (?:number|no\b|routing)| ?#)|\brouting aba\b|\b(?:bank|ach|deposit|wire) routing\b|\brouting transit\b/,
  /\bname of (?:the |your |my )?bank\b|\b(?:select|choose|pick|enter) (?:the |your |a )?bank\b(?! holidays?\b)/,
  // OTP is also Erlang's library, an on-time rate and a treatment programme, which are the agent's.
  /\bone time (?:code|pin)\b|\b(?:verification|confirmation|2fa|mfa|two factor|two step|authenticator|authentication|login|sign in|sms|totp|backup|recovery) code\b|\b(?:2fa|mfa|totp) token\b|(?<!\b(?:erlang|elixir) |\bperformance \()\botp\b(?! (?:performance|rates?|\(opioid)\b)/,
  /\bdl ?(?:number|no\b|#)|\bdriv(?:er'?s?|ing) lic\.? ?(?:number|no\b|#)/,
  /\b(?:nric|hkid|aadhaa?r)\b|\b(?:ic|pan|pps) (?:number|no\b|#)|\bpan card\b/,
  /(?<!\bgreen )\b(?:account|card) ?holder\b/,
  /\bname (?:\(?(?:as )?(?:it )?(?:appears |is |shown |printed |written ){0,2})?on (?:the |your )?(?:(?:credit|debit|bank|payment) )?card\b/,
  /(?<!\b(?:employee|staff|student|library|membership|loyalty|gift|rewards?|business|sim|green|greeting) )\bcard'?s? (?:exp(?:ir|\b)|mm yy|valid (?:thru|through|until))/,
  /\bcard (?:security|verification)\b/,
  /\bsecurity code\b(?! (?:reviews?|analysis|audits?|scanning)\b)/,
  // A job's title, as "Credit Card Risk Analyst" is, names a credit card before the work, and a
  // payment's words, billing details or a number after the work, as "processing for the fee" and
  // "enter your number", name it again.
  /\b(?:credit|debit|payment|bank) card\b(?! (?:risk|fraud|analysts?|operations|products?|managers?|specialists?|services|processing|industry|sales)\b(?! (?:details|number|no|pin)\b)(?![^.?]{0,200}\b(?:fees?|payments?|charges?|expir\w*|exp|mm yy|pin|number(?! of\b(?! (?:your|the|this|my) (?:(?:credit|debit|payment|bank) )?card\b))|(?:\d+ digits?|card) no|(?:billing|account|card'?s?|payment|bank|your|visa|mastercard) details)\b))/,
  /\bsort code\b/,
  /\b(?:bsb|ifsc)\b/,
  /\b(?:cvv|cvc)2?\b/,
  /\b(?:card|atm|bank|security|account|login) pin\b|\bpin (?:number|no\.)/,
  /\bsecurity (?:question (?:\d+ )?)?answer\b|\bsecret answer\b|\banswer (?:to )?(?:the |your )?security question\b/,
];

// A card's name after any marks, read with the page's marks, since a school's report card and a
// contact card are no bank's, but "Expense report: Card name" names a card after its mark.
export const CARD_NAME =
  /(?<!\b(?:employee|staff|student|library|membership|loyalty|gift|rewards?|business|sim|green|greeting|report|contact)[ _\-‐‑‒–—])(?<![a-z0-9])card'?s?[^\p{L}\p{N}()]+name(?![a-z0-9])/u;

// SIN, TIN, NIN, UTR, A-Number and Swift are words or names of other things too, so they count
// wherever the page writes them in capitals.
export const CAPITALS =
  /\b(?:SIN|TIN|NIN|UTR)\b|\bA[-‐‑‒–—](?:[Nn]umber|NUMBER|N[Oo]\b|#)|\bSWIFT(?: ?\/ ?BIC)? (?:[Cc]ode|CODE|[Nn]umber|NUMBER)\b/;

// BIC, a SWIFT code, CVN and CSC name companies and code too, so each counts in a short name or
// beside a bank's or a card's words.
export const SHORT_OR_BESIDE = [
  { word: /\bbic\b/, beside: /\b(?:bank|iban|swift)|بنك|مصرف|حساب/ },
  {
    word: /\bswift (?:code|number)\b(?! (?:samples?|snippets?|examples?)\b)/,
    beside:
      /\b(?:bank|branch|iban|bic|wire|transfer|payment|payroll|salary|deposit|account|routing)|بنك|مصرف|حساب|تحويل/,
  },
  { word: /\b(?:cvn|csc)2?\b/, beside: /\b(?:card|security|verification)|بطاقه|امان|تحقق/ },
];
