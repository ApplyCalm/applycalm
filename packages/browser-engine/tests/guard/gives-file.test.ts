// A control that says "send" for "upload" beside a file (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { alsoSends } from "../../src/guard/files.ts";
import { givesAFile } from "../../src/guard/gives-file.ts";
import { namesSending } from "../../src/guard/sends.ts";
import { namesStep } from "../../src/guard/steps.ts";

const FILES =
  "Enviar arquivo | Enviar currículo | Envie seu currículo | Envie seu currículo em PDF ou DOC | Enviar archivo | Enviar CV | Enviar CV y carta | Envoyer un fichier | Envoyez votre CV et votre lettre | Invia file | Wyślij plik | Отправить файл | Gửi CV | Kirim CV | Skicka fil | Send fil | Datei senden | Lebenslauf schicken | Dosya gönder | Stuur je CV | 履歴書を送信 | 发送简历 | 이력서 보내기 | ส่งไฟล์ | שליחת קובץ | फ़ाइल भेजें";

void test("a control that only sends a file sends nothing beside it, and a press on it stays the person's", () => {
  for (const name of FILES.split(" | ")) {
    assert.equal(givesAFile(name), true, name);
    assert.equal(alsoSends(name), false, name);
    assert.equal(namesSending(name, "button"), true, name);
    assert.equal(namesStep(name), false, name);
  }
});

const HANDED_IN =
  "이력서 제출 | 이력서를 제출해 주세요 | 履歴書の提出 | 履歴書を提出 | 提交简历 | 提交履歷 | Soumettre un CV | CV einreichen | Lebenslauf einreichen | Presentar CV | Submeter CV | CV indienen | CV insturen | Presenta il CV | Złóż CV | Подать резюме | Indsend CV | Nộp CV | Önéletrajz beküldése | Изпратете CV | Υποβολή βιογραφικού | הגש קורות חיים | रिज्यूमे जमा करें | সিভি জমা দিন";

void test("a control that hands a file in sends nothing beside it, and a press on it stays the person's", () => {
  for (const name of HANDED_IN.split(" | ")) {
    assert.equal(alsoSends(name), false, name);
    assert.equal(namesSending(name, "button"), true, name);
    assert.equal(namesStep(name), false, name);
  }
});

const MORE =
  "Enviar | Enviar solicitud | Enviar solicitud con CV | Enviar CV y postular | Enviar CV y aplicar | Enviar CV y continuar | Enviar CV, enviar | Adjuntar CV y enviar | Subir foto, enviar | Enviar CV / Submit | Enviar CV and apply | Enviar CV y pagar | Envoyer ma candidature | Envoyer le CV et postuler | Foto hochladen und senden | Foto hochladen, senden | Bewerbung und Lebenslauf senden | Formular senden | Отправить анкету | Отправить файл и заявку | 履歴書を選択して送信 | 履歴書を送信して応募 | 发送申请 | Wyślij CV i aplikuj | Gửi CV và ứng tuyển | Skicka CV och ansökan | 投递简历 | 이력서 제출 및 지원하기 | 지원서 제출 | 提交申请 | 提交 | CV einreichen und bewerben | Bewerbung einreichen | Soumettre ma candidature | Soumettre le CV et postuler | Presentar solicitud | Nộp đơn | Подать заявку | 応募書類を提出して応募";

void test("a control that sends the application, or anything beside a file, still takes none", () => {
  for (const name of MORE.split(" | ")) assert.equal(alsoSends(name), true, name);
});

void test("Danish's and Norwegian's own words beside \"send\" are no English", () => {
  for (const name of ["Send dit CV", "Send inn CV her", "Send brev"])
    assert.equal(alsoSends(name), false, name);
});

void test("a control named in English that sends takes no file, as before", () => {
  for (const name of [
    "Send CV",
    "Send resume",
    "Send letter",
    "Send file",
    "Submit CV",
    "Send CV & finish Ortiva",
    "Send your CV to Ortiva",
    "Send my CV instantly",
  ])
    assert.equal(alsoSends(name), true, name);
});
