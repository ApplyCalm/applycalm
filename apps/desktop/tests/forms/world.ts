// Made-up forms in the languages of other countries, each with what forms there really do: masks
// that write a number their own way, dates in lists of month names, a kana field that takes no
// other letters, dialling codes a list shows short, and a Japanese page in Shift_JIS.
import { readFile } from "node:fs/promises";
import type { ServerResponse } from "node:http";
import { join } from "node:path";

export const WORLD = ["de", "fr", "es", "pt-br", "ja", "he", "fa", "hi", "zh", "ko"] as const;
export type WorldPage = (typeof WORLD)[number];

const folder = join(import.meta.dirname, "pages", "world");

/** Each character Shift_JIS holds, with its bytes, as Node only reads that encoding. */
function shiftJis(): ReadonlyMap<string, readonly number[]> {
  const decoder = new TextDecoder("shift_jis");
  const bytes = new Map<string, readonly number[]>();
  const add = (...each: number[]) => {
    const letter = decoder.decode(Uint8Array.from(each));
    if (lettersOf(letter).length === 1 && letter !== "\uFFFD" && !bytes.has(letter))
      bytes.set(letter, each);
  };
  for (let one = 0; one < 0x80; one += 1) add(one);
  // The half-width kana.
  for (let one = 0xa1; one <= 0xdf; one += 1) add(one);
  for (let first = 0x81; first <= 0xfc; first += 1)
    for (let second = 0x40; second <= 0xfc; second += 1) add(first, second);
  return bytes;
}

/** The characters of `text`, each whole. */
const lettersOf = (text: string): string[] => Array.from(text);

/** `text` in Shift_JIS, which stops the tests on a character it does not hold. */
export function inShiftJis(text: string): Buffer {
  const bytes = shiftJis();
  return Buffer.from(
    lettersOf(text).flatMap((letter) => {
      const found = bytes.get(letter);
      if (found === undefined) throw new Error(`Shift_JIS has no ${letter}`);
      return [...found];
    }),
  );
}

/** What each form's site says once the form reached it. */
export const THANKS: Readonly<Record<WorldPage, string>> = {
  de: "Ihre Bewerbung wurde erfolgreich übermittelt.",
  fr: "Votre candidature a bien été envoyée.",
  es: "Hemos recibido tu candidatura.",
  "pt-br": "Recebemos sua candidatura.",
  ja: "ご応募を受け付けました。",
  he: "מועמדותך התקבלה בהצלחה.",
  fa: "درخواست شما با موفقیت ثبت شد.",
  hi: "आपका आवेदन सफलतापूर्वक जमा हो गया है।",
  zh: "您的申请已提交成功。",
  ko: "지원서가 성공적으로 제출되었습니다.",
};
/** What the button that sends each form says, or its first one for a form it shows again. */
export const SENDS: Readonly<Record<WorldPage, readonly string[]>> = {
  de: ["Bewerbung absenden"],
  fr: ["Envoyer ma candidature"],
  es: ["Enviar solicitud"],
  "pt-br": ["Enviar candidatura"],
  ja: ["入力内容を確認する", "この内容で応募する"],
  he: ["שליחת מועמדות"],
  fa: ["ارسال درخواست"],
  hi: ["आवेदन जमा करें"],
  zh: ["提交申请"],
  ko: ["지원서 제출"],
};

const pageOf = (lang: string, body: string) =>
  Buffer.from(
    `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>${lang}</title>${body}`,
  );

const read = (name: string) => readFile(join(folder, `${name}.html`), "utf8");

/**
 * What answers a page of WORLD at /world/<its code>, and each form's sent answers at
 * /applications?sent=<its code>, and gives whether `address` is one. The Japanese form shows the
 * answers for a last look first, as most forms there do.
 */
export async function worldAnswers(): Promise<
  (address: string, response: ServerResponse) => boolean
> {
  const parts = await read("parts");
  const pages = new Map<string, Buffer>();
  for (const name of WORLD) {
    const page = (await read(name)).replace("{{parts}}", parts);
    pages.set(`/world/${name}`, name === "ja" ? inShiftJis(page) : Buffer.from(page));
  }
  for (const name of WORLD)
    pages.set(`/applications?sent=${name}`, pageOf(name, `<h1>${THANKS[name]}</h1>`));
  const sends = `<form method="post" action="/applications?sent=ja"><button>${SENDS.ja[1]}</button></form>`;
  pages.set("/applications?look=ja", pageOf("ja", `<h1>入力内容の確認</h1>${sends}`));
  return (address, response) => {
    const page = pages.get(address);
    // No page's charset stands in its header, so the page's own <meta> alone tells it.
    if (page !== undefined) response.writeHead(200, { "content-type": "text/html" }).end(page);
    return page !== undefined;
  };
}
