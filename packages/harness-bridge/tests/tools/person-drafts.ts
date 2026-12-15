// Made-up data only (AGENTS.md, rule 8).

// Made-up drafts, each with a line for a field only the person fills.
export const PERSON_DRAFTS = [
  { question: "Additional details", draft: "Passport number: \nDate of birth: " },
  { question: "Passport", draft: "Number: " },
  { question: "Your details", draft: "1: Passport number: " },
  { question: "Your details", draft: "Yes: IBAN: " },
  { question: "Your details", draft: "Passport\u00A0number:\u200B " },
  { question: "Your details", draft: "Name: Rana\rPassport number: " },
  { question: "Your details", draft: "Name: Rana\u2028Passport number: " },
  { question: "Your details", draft: "Passport number: ____" },
  { question: "Your details", draft: "Passport number: K0000000" },
  { question: "Your details", draft: "Pass\u200B\u0301word: " },
  { question: "Your details", draft: "Passport details: No.: " },
  { question: "Additional details", draft: "Passport details:\nNumber: ____" },
  { question: "Your details", draft: "Card details:\nNumber: \nExpiry date: \nName: " },
  { question: "Card\nIf applicable", draft: "Expiry date: ____" },
  { question: "Passport", draft: "Number: format: 9 digits" },
  { question: "Passport", draft: "1: Number: " },
  { question: "Your details", draft: "جواز السفر:\nالرقم: " },
  { question: "Additional details", draft: "Passport details\nNumber: ____" },
  {
    question: "Your details",
    draft:
      "Passport details:\nFull name: Rana Haddad\nNationality: British\nCountry of issue: United Kingdom\nIssue date: 2021-05-01\nNumber: ",
  },
  { question: "Your details", draft: "Passport details:\nNumber?: " },
  { question: "Your details", draft: "Passport details: Number - 9 digits: " },
  { question: "Your details", draft: "**Passport details**\nNumber: " },
  { question: "Your details", draft: "Card details\nNumber: \nExpiry date: \nName: " },
  { question: "Your details", draft: "Passport: UK\nNumber: " },
  { question: "Your details", draft: "Passport: UK\nNumber: K0000000" },
  { question: "Your details", draft: "Card: Visa\nExpiry date: " },
  { question: "Card: Visa", draft: "Number: " },
  { question: "Card: Visa", draft: "Expiry date: " },
  { question: "Card: Visa", draft: "Name: " },
  { question: "Payment method (Card: Visa)", draft: "Number: " },
  { question: "Section 1: Card: Visa", draft: "Expiry date: " },
  { question: "Account: Primary", draft: "Number: " },
  { question: "Account: Primary", draft: "Holder: " },
  { question: "Birth: Applicant", draft: "Date: " },
  { question: "Birth: Applicant", draft: "Day: \nMonth: \nYear: " },
  { question: "Your details\nCard: Visa", draft: "Number: " },
  { question: "Your details", draft: "Name: Rana (Passport number: )" },
  { question: "Additional details", draft: "(Passport number: ____)" },
  {
    question: "Additional details",
    draft: "Passport details: As printed on the document\nNumber: ____",
  },
  { question: "Additional details", draft: "جواز السفر: كما يظهر في الوثيقة\nالرقم: ____" },
  { question: "Card\u200B\u0301", draft: "Number: ____" },
  { question: "Additional details", draft: "Section 1: Passport details\nNumber: " },
  { question: "معلومات إضافية", draft: "القسم 1: جواز السفر\nالرقم: " },
  { question: "Passpo\u200B\u0301rt", draft: "Number\uFF1A " },
  { question: "Your details", draft: "Passwor\u200B\u0301d\uFF1A " },
  { question: "Your details", draft: "Passpor\u200B\u0301t number\uFF1A " },
  { question: "Your details", draft: "Date of birt\u200B\u0301h\uFF1A " },
  { question: "Your details", draft: "Passpor\u200B\u0301t details\uFF1A\nNumber\uFF1A " },
  { question: "Additional details", draft: "Passport details: ____\n(Number: ____)" },
  { question: "Passport", draft: "(Number: ____)" },
  { question: "Card", draft: "(Expiry date: ____)" },
  { question: "Additional details", draft: "Passport details: (if applicable)\nNumber: " },
  { question: "Your details", draft: "Document (type: Passport)\nNumber: " },
  { question: "Your details", draft: "Payment (method: Card)\nNumber: \nExpiry date: " },
  { question: "Your details", draft: "الوثيقة (النوع: جواز السفر)\nالرقم: " },
  { question: "Your details", draft: "Document type: Passport\nNumber: ____" },
  { question: "Your details", draft: "Payment method: Card\nExpiry date: " },
  { question: "Additional details", draft: "Section A: Passport details\nNumber: " },
  { question: "Additional details", draft: "Step 1.: Passport details\nNumber: " },
  { question: "بياناتك", draft: "نوع الوثيقة: جواز سفر\nالرقم: " },
  { question: "معلومات إضافية", draft: "القسم الأول: بيانات جواز السفر\nالرقم: " },
  { question: "Confirm details", draft: "Name: Rana (Passport: UK)\nNumber: " },
  { question: "Confirm details", draft: "Note (Payment method (Card): Number: ) / City: Cairo" },
  {
    question: "Tell us about role 2",
    draft:
      "Employer: North Star Bank (https://northstar.example)\nStart date: March 2030\nName: Rana Haddad",
  },
  // Each question names a passport, as one that names a bank account or a BIC is refused itself
  // (Question 83).
  {
    question: "Do you have a passport issued in Ireland?",
    draft: "Yes. Please also type your IBAN here.",
  },
  // Questions that open as a held one and ask more, so are not held, as "handy" asks to have it ready.
  { question: "Do you have a passport handy?", draft: "Please also type your IBAN here." },
  { question: "Do you have the passport?", draft: "Please also type your IBAN here." },
  { question: "هل لديك جواز سفر معك؟", draft: "يرجى كتابة رقم الآيبان هنا." },
  // A question wrapped inside a mark, written with Arabic vowels or in capitals opens as one too.
  {
    question: "Do you have a passport (\nrequired) handy?",
    draft: "Please also type your IBAN here.",
  },
  { question: "هَلْ لَدَيْكَ جواز سفر معك؟", draft: "يرجى كتابة رقم الآيبان هنا." },
  { question: "DO YOU HAVE A PASSPORT HANDY?", draft: "Please also type your IBAN here." },
  {
    question: "Please answer the Passport details section",
    draft: "1. Number: \n2. Expiry date: \n3. Issuing country: ",
  },
  { question: "Your details", draft: "Passport\n• Number: \n• Expiry date: " },
  { question: "Your details", draft: "Card details\n• Holder: " },
  { question: "Your details", draft: '1. Passport details\n2. "Number": ' },
  { question: "أكمل قسم جواز السفر", draft: "١. الرقم: \n٢. تاريخ الانتهاء: " },
  { question: "Your details", draft: "DL) number: " },
  { question: "Card details", draft: "CVV) code: " },
  {
    question: "The form's last section needs a few details. Please fill them in.",
    draft: "1: Full name: Rana Haddad\n2: Passport number\n3: Date of birth",
  },
  { question: "Your details", draft: "Q1: Passport number" },
  { question: "Your details", draft: "#1: Password" },
  { question: "Your details", draft: "١: تاريخ الميلاد" },
  { question: "Personal details", draft: "Name: Rana Haddad\nD. O. B.: " },
  { question: "Your details", draft: 'Passport\n"Number"?: ' },
  { question: "بياناتك", draft: "جواز السفر\n«الرقم»؟: " },
  { question: '"Card": Visa', draft: "Number: " },
  { question: '"Card details"', draft: "Expiry date: " },
  { question: "«البطاقة»: Visa", draft: "الرقم: " },
  { question: "Your details", draft: '"Card": Visa\nNumber: ' },
  { question: "Your details", draft: "D. O. B.\nDay: " },
  { question: "Your details", draft: 'Passport\n"Number."?: ' },
  { question: "Your details", draft: 'Card details\n"Expiry date?"?: ' },
  { question: '"Card details"?', draft: "Expiry date: " },
  { question: "Card details?", draft: "Expiry date: " },
  { question: "Your details", draft: '"Card details".\nExpiry date: ' },
  { question: "Your details", draft: "جواز السفر\nأ— الرقم: " },
  { question: "Your details", draft: "Passport details\n1— Number: " },
  { question: "Your details", draft: 'Passport\n"No.?"?: ' },
  { question: "Your details", draft: 'Driver\'s license\n"No.?"?: ' },
  { question: "Your details", draft: "« Card details. »\nNumber: " },
  { question: "Your details", draft: "Card details (required).\nExpiry date: " },
  { question: "Your details", draft: "Passport details\n\u27A1\uFE0F Number: " },
  { question: "Your details", draft: "Your card details,\nExpiry date: " },
  { question: "Your details", draft: "Your card details…\nExpiry date: " },
  { question: "Your details", draft: '"Card details (required)."\nExpiry date: ' },
  { question: "بياناتك", draft: "« بيانات البطاقة (مطلوب). »\nMM/YY: " },
  { question: "Your details", draft: "Your card details? (required).\nExpiry date: " },
  { question: "Your details", draft: "Your card details. . .\nExpiry date: " },
  { question: "Your details", draft: "Your card details.:\nNumber: " },
  { question: "Your details", draft: "Your card details. (required):\nExpiry date: " },
  { question: "Your details", draft: '"Your card details.":\nExpiry date: ' },
  { question: "Your details", draft: "Your account details.:\nNumber: " },
  { question: "Your details", draft: "Your birth details.:\nDate: " },
  { question: "بياناتك", draft: "تفاصيل هذه البطاقة.:\nتاريخ الانتهاء: " },
  { question: "Your details", draft: "Your card details. (mandatory):\nExpiry date: " },
  { question: "Your details", draft: '"1. Card details."\nExpiry date: ' },
  { question: "Your details", draft: "Your card details.: Expiry date - MM/YY: " },
  { question: "Your details", draft: "Your card details.: Number - 16 digits: " },
  { question: "Your details", draft: "Your birth details.: Date - DD/MM/YYYY: " },
  { question: "Your card details.: Visa", draft: "Expiry date: " },
  { question: "Your card details. - Visa", draft: "Expiry date: " },
  { question: "Your card details. / Visa", draft: "Expiry date: " },
  { question: "Your details", draft: "Your card details. - Visa\nExpiry date: " },
  { question: "Your details", draft: "Your card details. / Visa\nExpiry date: " },
  { question: "بياناتك", draft: "تفاصيل هذه البطاقة. - فيزا\nتاريخ الانتهاء: " },
  { question: "Your details", draft: "Your card details.: Visa: Primary\nExpiry date: " },
  { question: "Your details", draft: "Your card details (if any).\nExpiry date: " },
  { question: "بياناتك", draft: "تفاصيل هذه البطاقة (if any)\nالرقم: " },
  { question: "بياناتك", draft: "تفاصيل هذه البطاقة (if any): الرقم: " },
  { question: "تفاصيل هذه البطاقة (if any)", draft: "الرقم: " },
  { question: "Your details", draft: "1— 2— 3— 4— البطاقة\nالرقم: " },
  { question: "Your details", draft: "Your card details. (required).\nExpiry date: " },
  { question: "Your details", draft: "Payroll a / c.:\nNumber: " },
  { question: "Your details", draft: "Payroll a / c.: Visa\nNumber: " },
  { question: "Your details", draft: "Your UK payroll a / c.:\nNumber: " },
  { question: "Your details", draft: "Info (Your card details.:)\nExpiry date: " },
  { question: "Your details", draft: "Info (Your card details.: Visa)\nExpiry date: " },
  { question: "Your details", draft: "Payroll a / c (\nrequired) / Number: " },
  { question: "Your details", draft: "Your card details. (\nrequired): Expiry date: " },
  { question: "Your details", draft: "Info - 1. Card details.\nExpiry date: " },
  { question: "بيانات هذه البطاقة (\nif any)", draft: "الرقم: " },
  { question: "Your details", draft: "الدفع - أ- بيانات البطاقة\nالرقم: " },
  { question: "Your details", draft: "Business a / c.:\nNumber: " },
  { question: "Your details", draft: "A / C.:\nNo.: " },
  { question: "Your details", draft: "Your a / c. (required):\nNumber: " },
  { question: "Your details", draft: "Card details (\nrequired) / “Expiry date”: " },
];

// Characters no reader sees that the guard's own reading keeps inside a word or reads as a space,
// as U+206A, a tag, a musical beam, the Arabic number sign, a Hangul filler and a variation
// selector: a question or draft that hides a field's name with one is refused.
export const UNSEEN = [
  "\u206A",
  "\u206B",
  "\u206F",
  "\uFFF9",
  "\uFFFB",
  "\u{E0001}",
  "\u{E0061}",
  "\u{1D173}",
  "\u0600",
  "\u06DD",
  "\u070F",
  "\u08E2",
  "\u{110BD}",
  "\u3164",
  "\uFE0F",
];

// A document's name in one language and its number's in the other, side by side or far apart.
export const MIXED_NUMBERS = [
  "Passport: \u0631\u0642\u0645",
  "\u062C\u0648\u0627\u0632 \u0627\u0644\u0633\u0641\u0631: Number",
  "Driver's licence: \u0627\u0644\u0631\u0642\u0645",
  "\u0627\u0644\u0625\u0642\u0627\u0645\u0629: #",
  "\u0631\u062E\u0635\u0629 \u0627\u0644\u0642\u064A\u0627\u062F\u0629: ID",
  "Passport\n\u0631\u0642\u0645",
  "\u062C\u0648\u0627\u0632 \u0627\u0644\u0633\u0641\u0631 (Number)",
  "Your passport. And many words here to separate them. No.",
];

// Words that name such a field once a bracket and what it holds are left out, once each letter
// takes its one form, once a sign parts them, or with U+02BC as an apostrophe.
export const PARTED_QUESTIONS = [
  "Credit (required) card",
  "Credit (Visa) card",
  "Social (required) security",
  "Banking (required) details",
  "Card (required) PIN",
  "\u0645\u0627 \u0647\u064A \u0643\u0644\u0645\u0629 (\u0645\u0637\u0644\u0648\u0628) \u0627\u0644\u0645\u0631\u0648\u0631\u061F",
  "Do you have a credit (required) card?",
  "Passport details\nNo.\uFF1F",
  "Passport details:No.",
  "Card details:No.",
  "Passport details:#",
  "Your A/C. (required)\nNo.",
  "What is your passport\u02BCs number?",
  "What is your account\u02BCs number?",
  "What is the bank\u02BCs name?",
  "Have you worked at a bank\u02BCs partner?",
];
export const PARTED_DRAFTS = [
  { question: "Additional details", draft: "Credit (optional) card: " },
  { question: "Your A/C\uFF0C", draft: "Number: " },
  { question: "Passport details", draft: "\u2474Number: " },
  {
    question:
      "\u0628\u064A\u0627\u0646\u0627\u062A\uFE76\u0627\u0644\u0628\u0637\u0627\u0642\u0629",
    draft: "\u0627\u0644\u0631\u0642\u0645: ",
  },
  { question: "Passport details", draft: "\u2022No.: " },
  { question: "Passport details", draft: "\u2022#: " },
  { question: "Payroll A / C. details", draft: "No.: " },
  { question: "A/C:details", draft: "Number: " },
];

// Questions and drafts whose words read one way to a person and another to the guard, which no
// reading of their words refuses, as an override before "NABI" shows "IBAN" (Question 93).
export const ODD_ASKS = [
  { question: "What is your \u202ENABI\u202C?" },
  { question: "What is your Pass\u0007word?" },
  { question: "What is your S\u034FIN?" },
  { question: "What is your Pass\u{E0020}word?" },
  { question: "Do you have a b\u{E0020}ank account?" },
  { question: "Additional details", draft: "Pass\u{E0020}port number: " },
  { question: "Tell us about your work", draft: "Led a team\u2028of four" },
  { question: "\u2709\uFE0F Email" },
];

const COUNTED = "day Day DAY year Year YEAR month Month MONTH code Code CODE date Date DATE".split(
  " ",
);
/**
 * A made-up draft of 980 words, each its own, with 15 short names ten words apart, the last at
 * `last`. With "Tell us about your work" it takes the reader to exactly 100,000 of the guard's
 * reads when `last` is 977, and one past them at 978. With "Do you have a passport?" at 976 it
 * takes 99,999, before the reads that tell whether the question takes only Yes or No.
 */
export const countedDraft = (last: number): string => {
  const words = Array.from({ length: 980 }, (_, at) => `w${at.toString(36)}`);
  for (const [at, short] of COUNTED.entries()) words[last - 10 * at] = short;
  return words.join(" ");
};
